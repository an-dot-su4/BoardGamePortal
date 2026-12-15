// 朝の魚市場の画面
import { h } from '../../js/util.js';
import { FISH, LOTS, MONEY_PER_POINT, SET_POINTS } from './logic.js';

const fish = id => FISH.find(f => f.id === id);

export function createUI(root, api) {
  let view = null;

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const mine = v.players.find(p => p.id === me);
    const myTurn = me && v.phase === 'bid' && v.turn === me;

    let status;
    if (v.phase === 'end') status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);
    else if (myTurn) status = h('strong', {}, `🟡 あなたの番です。値を上げる？ それともおりる？`);
    else status = h('span', {}, `${nameOf(v.turn)} さんが考えています`);

    const lotBox = v.phase === 'bid'
      ? h('div', { class: 'result-box uo-lot' },
          h('div', { class: 'uo-box' }, h('span', { class: 'uo-icon' }, fish(v.lot).icon), h('strong', {}, fish(v.lot).name)),
          h('div', { class: 'uo-info' },
            h('div', { class: 'small muted' }, `第${v.lotNo + 1}箱 / 全${LOTS}・競り人 ${nameOf(v.auctioneer)} さん`),
            h('div', { class: 'uo-high' }, v.highBy ? `いまの値 ${v.high}文（${nameOf(v.highBy)} さん）` : 'まだ値がついていない'),
            mine ? h('div', { class: 'small' }, `あなたが取ると +${SET_POINTS[Math.min(4, mine.catch[v.lot] + 1)] - SET_POINTS[mine.catch[v.lot]]}点（いま${mine.catch[v.lot]}箱）`) : null,
          ),
        )
      : null;

    const actions = myTurn
      ? h('div', { class: 'game-actions' },
          [1, 2, 5].map(d => {
            const amt = v.high + d;
            return h('button', { class: ['btn', d === 1 && 'primary'].filter(Boolean).join(' '), type: 'button', disabled: amt > mine.money, onclick: () => api.send({ type: 'bid', amount: amt }) }, `${amt}文`);
          }),
          h('button', { class: 'btn uo-pass', type: 'button', onclick: () => api.send({ type: 'pass' }) }, 'おりる'),
          h('span', { class: 'small muted' }, `手持ち ${mine.money}文`),
        )
      : null;

    const table = h('div', { class: 'result-box uo-table-wrap' },
      h('table', { class: 'uo-table' },
        h('thead', {}, h('tr', {}, h('th', {}, ''), FISH.map(f => h('th', { title: f.name }, f.icon)), h('th', {}, '💰'), h('th', {}, '点'))),
        h('tbody', {}, v.players.map(p => h('tr', { class: [p.id === me && 'me', p.id === v.turn && 'turn'].filter(Boolean).join(' ') },
          h('th', {}, p.name, p.bot ? '🤖' : '', v.phase === 'bid' && p.out ? h('span', { class: 'muted' }, ' おりた') : '', v.phase === 'bid' && p.id === v.highBy ? ' 👆' : ''),
          FISH.map(f => h('td', { class: p.catch[f.id] ? 'has' : '' }, p.catch[f.id] ? String(p.catch[f.id]) : '·')),
          h('td', {}, String(p.money)),
          h('td', { class: 'uo-score' }, String(p.score)),
        ))),
      ),
      h('div', { class: 'small muted' }, `同じ魚 1箱=1点・2箱=3点・3箱=6点・4箱=10点。残りのお金は${MONEY_PER_POINT}文で1点`),
      h('div', { class: 'small muted' }, 'これから出る箱: ', FISH.map(f => `${f.icon}${v.remaining[f.id]}`).join(' ')),
    );

    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}回の市`),
          h('span', { class: 'small muted' }, v.last ? (v.last.by ? `直前: ${fish(v.last.lot).icon} ${nameOf(v.last.by)} さんが${v.last.price}文` : `直前: ${fish(v.last.lot).icon} 流れた`) : ''),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        lotBox,
        actions,
        table,
        v.phase === 'end'
          ? h('div', { class: 'result-box' },
              h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
              h('ol', {}, v.players.slice().sort((a, b) => b.score - a.score || b.money - a.money).map(p => h('li', {}, `${p.name} — ${p.score}点（残り${p.money}文）${p.wins ? `・${p.wins}勝` : ''}`))),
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
      view = next;
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
