// うわさの株式市場の画面
import { h } from '../../js/util.js';
import { ROUND_COUNTS, cardLabel } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '📈 うわさの株式市場の設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, 'ラウンド数'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, rounds: Number(e.target.value) }) },
        ROUND_COUNTS.map(n => h('option', { value: n, selected: options.rounds === n }, `${n}ラウンド${n === 6 ? '（標準）' : ''}`)),
      ),
    ),
  );
}

const NS = 'http://www.w3.org/2000/svg';
function spark(values) {
  const w = 64, hgt = 22, max = Math.max(...values, 12), min = Math.min(...values, 8);
  const pts = values.map((v, i) => `${values.length === 1 ? w / 2 : (i * w) / (values.length - 1)},${hgt - ((v - min) / (max - min || 1)) * (hgt - 4) - 2}`).join(' ');
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
  svg.setAttribute('class', 'kb-spark');
  svg.setAttribute('aria-hidden', 'true');
  const line = document.createElementNS(NS, 'polyline');
  line.setAttribute('points', pts);
  svg.appendChild(line);
  return svg;
}

const sign = n => (n > 0 ? `+${n}` : String(n));
const rumorEl = r => h('span', { class: ['kb-card', r.d > 0 ? 'up' : 'down'].join(' ') }, cardLabel(r));

export function createUI(root, api) {
  let view = null;
  let plan = {};
  let planKey = '';

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const mine = v.players.find(p => p.id === me);
    const myTurn = me && v.phase === 'trade' && v.turn === me;
    const cost = v.companies.reduce((s, c) => s + (plan[c.id] ?? 0) * v.price[c.id], 0);
    const cashAfter = mine ? mine.cash - cost : 0;

    let status;
    if (v.phase === 'trade') status = myTurn ? h('strong', {}, '🟡 あなたの番です。売り買いを決めよう（売ったお金で買える）') : h('span', {}, `${nameOf(v.turn)} さんが売り買いを考えています`);
    else if (v.phase === 'result') status = h('strong', {}, '株価が動きました。次のラウンドへ');
    else status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);

    const set = (id, n) => { plan = { ...plan, [id]: n }; render(); };
    const rows = v.companies.map(c => {
      const held = mine?.shares[c.id] ?? 0;
      const q = plan[c.id] ?? 0;
      const last = v.history.at(-2)?.[c.id];
      const diff = v.phase !== 'trade' && last !== undefined ? v.price[c.id] - last : null;
      const maxBuy = Math.max(0, Math.floor((cashAfter + q * v.price[c.id]) / v.price[c.id]) - Math.max(0, q)) + Math.max(0, q);
      return h('div', { class: 'kb-row', dataset: { company: c.id } },
        h('div', { class: 'kb-co' }, h('span', { class: 'kb-icon' }, c.icon), h('span', {}, c.name)),
        h('div', { class: 'kb-price' },
          h('strong', {}, `${v.price[c.id]}円`),
          diff !== null ? h('span', { class: ['small', diff > 0 ? 'kb-up' : diff < 0 ? 'kb-down' : 'muted'].join(' ') }, ` ${sign(diff)}`) : '',
        ),
        spark(v.history.map(x => x[c.id]).concat(v.phase === 'trade' ? [] : []).slice(-9)),
        h('div', { class: 'small kb-held' }, me ? `持ち ${held}株` : ''),
        myTurn
          ? h('div', { class: 'kb-qty' },
              h('button', { class: 'btn kb-b', type: 'button', disabled: q <= -held, onclick: () => set(c.id, -held) }, '全売'),
              h('button', { class: 'btn kb-b', type: 'button', disabled: q <= -held, onclick: () => set(c.id, q - 1) }, '−'),
              h('span', { class: ['kb-n', q > 0 ? 'kb-up' : q < 0 ? 'kb-down' : ''].join(' ') }, q > 0 ? `買${q}` : q < 0 ? `売${-q}` : '0'),
              h('button', { class: 'btn kb-b', type: 'button', disabled: cashAfter < v.price[c.id], onclick: () => set(c.id, q + 1) }, '＋'),
              h('button', { class: 'btn kb-b', type: 'button', disabled: cashAfter < v.price[c.id], onclick: () => set(c.id, maxBuy) }, '全買'),
            )
          : null,
      );
    });

    const trades = v.trades.length
      ? h('div', { class: 'small' }, v.trades.map(t => {
          const parts = v.companies.filter(c => t.orders[c.id]).map(c => h('span', { class: t.orders[c.id] > 0 ? 'kb-up' : 'kb-down' }, `${c.icon}${t.orders[c.id] > 0 ? '買' : '売'}${Math.abs(t.orders[c.id])} `));
          return h('div', {}, `${nameOf(t.by)}: `, parts.length ? parts : h('span', { class: 'muted' }, '見送り'));
        }))
      : h('div', { class: 'small muted' }, 'まだだれも売り買いしていません');

    let result = null;
    if (v.result) {
      const r = v.result;
      result = h('div', { class: 'result-box' },
        h('h3', {}, v.phase === 'end' ? `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！` : `第${v.round}ラウンドの結果`),
        h('div', { class: 'small' }, '動いた理由: ニュース ', rumorEl(r.news), ' ＋ 全員のうわさ'),
        h('div', { class: 'kb-reveal' }, v.players.map(p => h('div', { class: 'small' }, `${p.name}: `, r.rumors[p.id].map(rumorEl)))),
        v.phase === 'end'
          ? h('ol', {}, v.players.slice().sort((a, b) => b.worth - a.worth).map(p => h('li', {}, `${p.name} — ${p.worth}円`)))
          : null,
        me && v.phase === 'result' ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, '次のラウンドへ') : null,
        me && v.phase === 'end' ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一度遊ぶ') : null,
      );
    }

    const anyPlan = Object.values(plan).some(Boolean);
    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.round}ラウンド / 全${v.totalRounds}`),
          h('span', { class: 'small' }, '📰 ニュース: ', rumorEl(v.news)),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        h('div', { class: 'seats' }, v.players.map(p =>
          h('div', { class: ['seat', p.id === v.turn && 'turn', p.id === me && 'me'].filter(Boolean).join(' ') },
            h('div', { class: 'name' }, p.name, p.bot ? ' 🤖' : ''),
            h('div', { class: 'small' }, `💰 ${p.cash}円`),
            h('div', { class: 'small muted' }, `合計 ${p.worth}円`),
          ),
        )),
        result,
        me && v.phase === 'trade'
          ? h('div', { class: 'result-box kb-mine' }, h('span', { class: 'small muted' }, 'あなただけが知っている「うわさ」: '), v.myRumors.map(rumorEl))
          : null,
        h('div', { class: 'result-box kb-board' }, rows),
        myTurn
          ? h('div', { class: 'game-actions' },
              h('span', { class: 'small' }, `取引のあと: ${cashAfter}円`),
              h('button', { class: 'btn primary', type: 'button', onclick: () => { const orders = plan; plan = {}; api.send({ type: 'trade', orders }); } }, anyPlan ? '取引を決める' : '見送る'),
              anyPlan ? h('button', { class: 'btn', type: 'button', onclick: () => { plan = {}; render(); } }, 'やり直す') : null,
            )
          : null,
        v.phase === 'trade' ? h('div', { class: 'result-box' }, h('div', { class: 'small muted' }, 'このラウンドの売り買い（うわさを読むヒント）'), trades) : null,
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
      const key = `${next.round}-${next.turn}`;
      if (key !== planKey) { plan = {}; planKey = key; }
      view = next;
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
