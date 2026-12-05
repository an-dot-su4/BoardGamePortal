// なわばり争奪の画面
import { h } from '../../js/util.js';
import { LANDS, LAND_ICONS, LAND_NAMES, ROUNDS } from './logic.js';

export function createUI(root, api) {
  let view = null;
  let plan = Array(LANDS).fill(0);
  let planKey = '';

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const mine = v.players.find(p => p.id === me);
    const planning = me && v.phase === 'plan' && !v.myOrder;
    const used = plan.reduce((a, b) => a + b, 0);
    const left = mine ? mine.army - used : 0;
    const set = (i, n) => { plan = plan.map((x, k) => (k === i ? Math.max(0, n) : x)); render(); };

    let status;
    if (v.phase === 'plan') status = planning ? h('strong', {}, '🟡 土地ごとに置く兵を決めよう（ほかの人には開くまで見えない）') : h('span', {}, `ほかの人が決めるのを待っています（${v.players.filter(p => !p.decided).map(p => p.name).join('・')}）`);
    else if (v.phase === 'result') status = h('strong', {}, `第${v.round}ラウンドの結果`);
    else status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);

    const shown = v.phase === 'plan' ? v.values : v.result.values;
    const lands = h('div', { class: 'nw-lands' }, shown.map((val, i) => {
      const r = v.phase !== 'plan' ? v.result : null;
      const winner = r?.won[i];
      return h('div', { class: ['nw-land', r && (winner ? (winner === me ? 'mine' : 'other') : 'none')].filter(Boolean).join(' '), dataset: { land: i } },
        h('div', { class: 'nw-head' }, h('span', { class: 'nw-icon' }, LAND_ICONS[i]), h('span', { class: 'small' }, LAND_NAMES[i])),
        h('div', { class: 'nw-val' }, `${val}点`),
        planning
          ? h('div', { class: 'nw-step' },
              h('button', { class: 'btn nw-b', type: 'button', disabled: !plan[i], onclick: () => set(i, plan[i] - 1) }, '−'),
              h('strong', { class: 'nw-n' }, String(plan[i])),
              h('button', { class: 'btn nw-b', type: 'button', disabled: left <= 0, onclick: () => set(i, plan[i] + 1) }, '＋'),
            )
          : v.phase === 'plan' && v.myOrder
            ? h('div', { class: 'small' }, `あなた: ${v.myOrder[i]}人`)
            : h('div', { class: 'nw-bids small' },
                v.players.map(p => h('div', { class: ['nw-bid', r.won[i] === p.id && 'win'].filter(Boolean).join(' ') }, `${p.name} ${r.orders[p.id][i]}`)),
                h('div', { class: 'nw-who' }, winner ? `🚩 ${nameOf(winner)}` : '取った人なし'),
              ),
      );
    }));

    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.round}ラウンド / 全${ROUNDS}`),
          h('span', { class: 'small muted' }, 'いちばん多く置いた人がその土地の点。同数ならだれも取れない'),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        h('div', { class: 'seats' }, v.players.map(p =>
          h('div', { class: ['seat', p.id === me && 'me'].filter(Boolean).join(' ') },
            h('div', { class: 'name' }, p.name, p.bot ? ' 🤖' : '', v.phase === 'plan' ? (p.decided ? ' ✅' : ' ⏳') : ''),
            h('div', { class: 'small' }, `${p.score}点`, v.phase !== 'plan' && v.result.gained[p.id] ? h('strong', { class: 'nw-gain' }, ` +${v.result.gained[p.id]}`) : ''),
            h('div', { class: 'small muted' }, `残りの兵 ${p.army}人`),
          ),
        )),
        lands,
        planning
          ? h('div', { class: 'game-actions' },
              h('span', { class: 'small' }, `このラウンドに使う兵 ${used}人（残り ${left}人）`),
              h('button', { class: 'btn primary', type: 'button', onclick: () => { const alloc = plan; plan = Array(LANDS).fill(0); api.send({ type: 'plan', alloc }); } }, used ? 'これで決める' : '今回は兵を出さない'),
              used ? h('button', { class: 'btn', type: 'button', onclick: () => { plan = Array(LANDS).fill(0); render(); } }, 'やり直す') : null,
            )
          : null,
        v.phase === 'result' && me ? h('div', { class: 'game-actions' }, h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, '次のラウンドへ')) : null,
        v.phase === 'end'
          ? h('div', { class: 'result-box' },
              h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
              h('ol', {}, v.players.slice().sort((a, b) => b.score - a.score || b.army - a.army).map(p => h('li', {}, `${p.name} — ${p.score}点（残りの兵 ${p.army}人）${p.wins ? `・${p.wins}勝` : ''}`))),
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一度遊ぶ') : null,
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
      const key = `${next.round}-${next.phase}`;
      if (key !== planKey) { plan = Array(LANDS).fill(0); planKey = key; }
      view = next;
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
