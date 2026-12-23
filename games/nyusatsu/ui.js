// いっせい入札の画面
import { h } from '../../js/util.js';
import { LABEL } from './logic.js';

function numCard(n, { onclick = null, cls = '', title = '' } = {}) {
  return h(onclick ? 'button' : 'span', { class: ['ny-card', cls].filter(Boolean).join(' '), type: onclick ? 'button' : null, onclick, dataset: { card: String(n) }, title }, LABEL(n));
}

export function createUI(root, api) {
  let view = null;
  let sel = null;

  function render() {
    const v = view;
    const me = v.me;
    const meP = v.players.find(p => p.id === me);
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const bidding = v.phase === 'bid' && meP;
    if (sel !== null && (!bidding || !meP.hand.includes(sel))) sel = null;
    const potValue = v.pot.reduce((a, b) => a + b, 0);

    let status;
    if (v.phase === 'end') status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);
    else if (meP && v.myPick === null) status = h('strong', {}, '🤫 出す札をこっそり選んでください');
    else status = h('span', {}, `ほかの人が選ぶのを待っています（${v.players.filter(p => p.picked).length}/${v.players.length}）`);

    const prize = v.phase === 'bid'
      ? h('div', { class: 'result-box ny-prize' },
          h('div', { class: 'small muted' }, `第${v.round}回 / 全13回`),
          h('div', { class: 'ny-pot' }, v.pot.map(n => numCard(n, { cls: 'prize' }))),
          h('div', { class: 'ny-value' }, v.pot.length > 1 ? `持ち越しで ${potValue}点！` : `${potValue}点`),
          h('div', { class: 'small muted' }, `残りの賞品: ${v.remainingPrizes.map(LABEL).join(' ') || 'なし'}`),
        )
      : null;

    const rev = v.lastReveal;
    const last = rev
      ? h('div', { class: 'ny-last' },
          h('span', { class: 'small muted' }, `第${rev.round}回（${rev.pot.map(LABEL).join('+')}）: `),
          v.players.map(p => h('span', { class: 'ny-bid' + (p.id === rev.winner ? ' win' : rev.picks[p.id] === rev.top ? ' tie' : '') }, `${p.name} `, numCard(rev.picks[p.id], { cls: 'mini' }))),
          h('span', { class: 'small' }, rev.winner ? `→ ${nameOf(rev.winner)} さん` : '→ 同じ数で持ち越し'),
        )
      : null;

    const hand = meP && v.phase === 'bid'
      ? h('div', {},
          h('strong', {}, 'あなたの手札'),
          h('div', { class: 'ny-hand' }, meP.hand.map(n => numCard(n, {
            cls: [sel === n && 'sel', v.myPick === n && 'picked'].filter(Boolean).join(' '),
            onclick: () => { sel = n; render(); },
          }))),
          h('div', { class: 'game-actions' },
            h('button', { class: 'btn primary', type: 'button', disabled: sel === null || sel === v.myPick, onclick: () => api.send({ type: 'pick', card: sel }) },
              sel === null ? '札を選んでください' : v.myPick !== null && sel !== v.myPick ? `${LABEL(sel)} に変える` : `${LABEL(sel)} で入札`),
            v.myPick !== null ? h('span', { class: 'small' }, `✅ ${LABEL(v.myPick)} で入札中（全員がそろうまで変えられる）`) : null,
          ),
        )
      : null;

    const table = h('div', { class: 'ny-rows' }, v.players.map(p => h('div', { class: 'ny-row' + (p.id === me ? ' me' : '') },
      h('div', { class: 'ny-name' }, p.name, p.bot ? ' 🤖' : '', v.phase === 'bid' ? h('span', { class: 'small' }, p.picked ? ' ✅' : ' 🤔') : ''),
      h('div', { class: 'ny-score' }, `${p.score}点`),
      p.hand.length ? h('div', { class: 'ny-left small muted' }, '残り ', p.hand.map(LABEL).join(' ')) : null,
    )));

    root.replaceChildren(
      h('div', { class: 'table ny' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}戦`),
          h('span', { class: 'small muted' }, 'いちばん大きい数を出した人が賞品をもらう'),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        prize,
        last,
        hand,
        v.phase === 'end'
          ? h('div', { class: 'result-box' },
              h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
              h('ol', {}, v.players.slice().sort((a, b) => b.score - a.score).map(p => h('li', {}, `${p.name} — ${p.score}点（${p.won.map(LABEL).join('・') || 'なし'}）${p.wins ? `・${p.wins}勝` : ''}`))),
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回') : null,
            )
          : null,
        table,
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
      if (view && next.round !== view.round) sel = null;
      view = next;
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
