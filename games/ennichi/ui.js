// 縁日めぐりの画面
import { h } from '../../js/util.js';
import { ALL_KINDS, FIRST, KINDS, SECOND, kindOf, totals } from './logic.js';

const cardEl = (c, { onclick = null, sel = false, mini = false } = {}) =>
  h(onclick ? 'button' : 'span', {
    class: ['en-card', `en-${c.k}`, sel && 'sel', mini && 'mini'].filter(Boolean).join(' '),
    type: onclick ? 'button' : null, onclick, dataset: { card: c.id }, 'aria-label': `${kindOf(c.k).name} ${c.v}`,
  }, h('span', { class: 'en-icon' }, kindOf(c.k).icon), h('strong', {}, String(c.v)), mini ? null : h('small', {}, kindOf(c.k).name));

export function createUI(root, api) {
  let view = null;

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const mine = v.players.find(p => p.id === me);
    const waiting = v.players.filter(p => !p.picked).map(p => p.name);

    let status;
    if (v.phase === 'pick') {
      status = me && !v.myPick
        ? h('strong', {}, '🟡 手札から1枚選ぼう（全員そろったら開いて、残りをとなりへ回す）')
        : h('span', {}, `ほかの人が選ぶのを待っています（${waiting.join('・')}）`);
    } else if (v.phase === 'result') status = h('strong', {}, `第${v.round}ラウンドの点数が出ました`);
    else status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);

    // 屋台ごとの合計（今の順位）
    const tot = Object.fromEntries(v.players.map(p => [p.id, totals(p.tableau)]));
    const top = Object.fromEntries(KINDS.map(k => [k.id, Math.max(0, ...v.players.map(p => tot[p.id][k.id]))]));
    const board = h('div', { class: 'result-box en-board' },
      h('table', { class: 'en-table' },
        h('thead', {}, h('tr', {}, h('th', {}, ''), KINDS.map(k => h('th', { title: k.name }, k.icon)), h('th', {}, '点'))),
        h('tbody', {}, v.players.map(p => h('tr', { class: p.id === me ? 'me' : '' },
          h('th', {}, p.name, p.bot ? '🤖' : '', v.phase === 'pick' ? h('span', { class: 'en-mark', title: p.picked ? '選んだ' : '考え中' }, p.picked ? ' ✅' : ' ⏳') : ''),
          KINDS.map(k => {
            const n = tot[p.id][k.id];
            return h('td', { class: n && n === top[k.id] ? 'lead' : '' }, n ? String(n) : '·');
          }),
          h('td', { class: 'en-score' }, String(p.score)),
        ))),
      ),
      h('div', { class: 'small muted' }, `屋台ごとに合計1位 ${FIRST}点・2位 ${SECOND}点、5種そろうと +${ALL_KINDS}点（ラウンドの終わりに計算）。🟨は今の1位`),
    );

    const lastPicks = v.lastPicks && v.phase === 'pick'
      ? h('div', { class: 'small en-last' }, '前のターンに取ったカード: ', v.players.map(p => h('span', { class: 'en-lastitem' }, `${p.name} `, cardEl(v.lastPicks[p.id], { mini: true }))))
      : null;

    let result = null;
    if (v.result && v.phase !== 'pick') {
      result = h('div', { class: 'result-box' },
        h('h3', {}, v.phase === 'end' ? `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！` : `第${v.round}ラウンドの点数`),
        h('ul', { class: 'small' }, v.players.map(p => {
          const r = v.result[p.id];
          const parts = KINDS.filter(k => r[k.id]).map(k => `${k.icon}${r[k.id]}`);
          if (r.all) parts.push(`5種+${r.all}`);
          return h('li', {}, `${p.name}: +${r.total}点（${parts.join(' ') || 'なし'}）・合計 ${p.score}点`);
        })),
        me && v.phase === 'result' ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, '次のラウンドへ') : null,
        me && v.phase === 'end' ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一度遊ぶ') : null,
      );
    }

    const handBox = me && v.phase === 'pick'
      ? h('div', {},
          h('strong', {}, `手札（${v.hand.length}枚）`),
          h('div', { class: 'en-hand' }, v.hand.map(c => cardEl(c, {
            onclick: v.myPick ? null : () => api.send({ type: 'pick', card: c.id }),
            sel: v.myPick === c.id,
          }))),
        )
      : null;

    const myTab = mine
      ? h('div', { class: 'small' }, h('strong', {}, 'あなたが取ったカード: '), h('div', { class: 'en-tab' }, mine.tableau.length ? mine.tableau.map(c => cardEl(c, { mini: true })) : h('span', { class: 'muted' }, 'まだありません')))
      : h('p', { class: 'muted' }, '👀 観戦中です');

    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.round}ラウンド / 全${v.totalRounds}`),
          h('span', { class: 'small muted' }, v.phase === 'pick' ? `${v.turnNo}/${v.turns}枚目・手札は${v.dir === 1 ? '左' : '右'}へ回る` : ''),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        result,
        handBox,
        lastPicks,
        board,
        myTab,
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
