// 坊主めくりの画面
import { h } from '../../js/util.js';
import { KINDS } from './logic.js';

function cardEl(kind, cls = '') {
  if (!kind) return h('span', { class: 'bz-card back ' + cls }, '百');
  const k = KINDS[kind];
  return h('span', { class: `bz-card ${kind} ${cls}` }, h('span', { class: 'bz-icon' }, k.icon), h('span', { class: 'bz-kind' }, k.name));
}

export function createUI(root, api) {
  let view = null;
  let seen = null;

  function render(flip) {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const myTurn = me && v.phase === 'play' && v.turn === me;
    const last = v.last;
    const shownKind = last && last.kind !== 'stop' ? last.kind : null;

    let status;
    if (v.phase === 'end') status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);
    else if (myTurn) status = h('strong', {}, v.flips ? `🎴 まだめくる？ めくり中の殿 ${v.pending}枚（止めると自分のもの）` : '🎴 あなたの番です。山から1枚めくろう');
    else status = h('span', {}, `${nameOf(v.turn)} さんがめくっています${v.pending ? `（めくり中 ${v.pending}枚）` : ''}`);

    let msg = '';
    if (last) {
      if (last.kind === 'tono') msg = `${nameOf(last.by)}: 殿（めくり中へ）`;
      else if (last.kind === 'hime') msg = `${nameOf(last.by)}: 姫！ ${last.got}枚もらった`;
      else if (last.kind === 'bozu') msg = `${nameOf(last.by)}: 坊主… ${last.lost}枚が場へ`;
      else msg = `${nameOf(last.by)}: 止めた（${last.got}枚）`;
    }

    const stage = h('div', { class: 'result-box bz-stage' },
      h('div', { class: 'bz-col' }, cardEl(null), h('div', { class: 'small' }, `山 ${v.deckCount}枚`)),
      h('div', { class: 'bz-col' }, shownKind ? cardEl(shownKind, flip ? 'flip' : '') : h('span', { class: 'bz-card empty' }), h('div', { class: 'small bz-msg ' + (shownKind ?? '') }, msg)),
      h('div', { class: 'bz-col' }, h('div', { class: 'bz-field' }, `場 ${v.field}枚`), h('div', { class: 'small muted' }, '姫が出たらもらえる')),
    );

    const actions = myTurn
      ? h('div', { class: 'game-actions bz-actions' },
          h('button', { class: 'btn primary bz-draw', type: 'button', onclick: () => api.send({ type: 'draw' }) }, '🎴 めくる'),
          h('button', { class: 'btn bz-stop', type: 'button', disabled: !v.flips, onclick: () => api.send({ type: 'stop' }) }, `✋ 止める（+${v.pending}）`),
        )
      : null;

    const rows = h('div', { class: 'bz-rows' }, v.players.map(p => h('div', { class: ['bz-p', p.id === v.turn && 'turn', p.id === me && 'me'].filter(Boolean).join(' ') },
      h('span', { class: 'bz-name' }, p.name, p.bot ? ' 🤖' : ''),
      h('span', { class: 'bz-pile' }, `${p.pile}枚`),
      p.id === v.turn && v.pending ? h('span', { class: 'small bz-pend' }, `めくり中 +${v.pending}`) : h('span'),
    )));

    root.replaceChildren(
      h('div', { class: 'table bz' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}戦`),
          h('span', { class: 'small muted' }, `残り: 殿${v.left.tono}・姫${v.left.hime}・坊主${v.left.bozu}`),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        stage,
        actions,
        v.phase === 'end' && me ? h('div', { class: 'game-actions' }, h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回')) : null,
        rows,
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
      const key = `${next.deckCount}`;
      const flip = seen !== null && seen !== key && typeof matchMedia === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      seen = key;
      view = next;
      render(flip);
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
