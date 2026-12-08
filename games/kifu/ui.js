// お祭りの寄付あつめの画面
import { h } from '../../js/util.js';
import { INCOME, LEVELS, ROUNDS } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '🎆 お祭りの寄付あつめの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '目標の高さ'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, level: e.target.value }) },
        Object.entries(LEVELS).map(([id, l]) => h('option', { value: id, selected: options.level === id }, `${l.label}（人数×${l.per}枚）${id === 'normal' ? '・標準' : ''}`)),
      ),
    ),
  );
}

export function createUI(root, api) {
  let view = null;
  let amount = 0;
  let key = '';

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const mine = v.players.find(p => p.id === me);
    const giving = me && v.phase === 'give' && v.myPledge === null;
    amount = Math.min(amount, mine?.coins ?? 0);
    const pct = Math.min(100, Math.round((v.fund / v.target) * 100));
    const left = ROUNDS - v.round + (v.phase === 'give' ? 1 : 0);

    let status;
    if (v.phase === 'give') status = giving ? h('strong', {}, '🟡 お祭り資金へいくら寄付する？（開くまでほかの人には見えない）') : h('span', {}, `ほかの人が決めるのを待っています（${v.players.filter(p => !p.decided).map(p => p.name).join('・')}）`);
    else if (v.phase === 'result') status = h('strong', {}, `第${v.round}ラウンドの寄付が開きました`);
    else status = h('strong', {}, v.success ? `🎆 お祭りは大成功！ ${v.winners.map(nameOf).join('・')} さんの勝ち` : '🌧️ 資金が足りず、お祭りは中止…全員の負け');

    const last = v.history.at(-1);
    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.round}ラウンド / 全${ROUNDS}`),
          h('span', { class: 'small muted' }, `毎ラウンド小判 ${INCOME}枚がもらえる`),
        ),
        h('div', { class: 'result-box kf-fund' },
          h('div', { class: 'row', style: { justifyContent: 'space-between' } },
            h('strong', {}, `🏮 お祭り資金 ${v.fund} / ${v.target}枚`),
            h('span', { class: 'small' }, v.fund >= v.target ? '目標達成！' : `あと ${v.target - v.fund}枚${v.phase !== 'end' ? `（残り${left}ラウンド）` : ''}`),
          ),
          h('div', { class: 'kf-bar' }, h('div', { class: ['kf-fill', v.fund >= v.target && 'ok'].filter(Boolean).join(' '), style: { width: `${pct}%` } })),
          h('div', { class: 'small muted' }, '目標に届かなければ全員の負け。届いたら、寄付の合計がいちばん少ない人を除いて、手元の小判がいちばん多い人の勝ち'),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        h('div', { class: 'seats' }, v.players.map(p =>
          h('div', { class: ['seat', p.id === me && 'me', (v.stingy ?? []).includes(p.id) && 'kf-stingy'].filter(Boolean).join(' ') },
            h('div', { class: 'name' }, p.name, p.bot ? ' 🤖' : '', v.phase === 'give' ? (p.decided ? ' ✅' : ' ⏳') : ''),
            h('div', { class: 'small' }, `手元 🪙${p.coins}`, last && v.phase !== 'give' ? h('span', { class: 'kf-gave' }, ` −${last.pledges[p.id]}`) : ''),
            h('div', { class: 'small muted' }, `寄付の合計 ${p.given}枚`),
          ),
        )),
        giving
          ? h('div', { class: 'result-box kf-give' },
              h('div', { class: 'kf-amount' },
                h('button', { class: 'btn', type: 'button', disabled: amount <= 0, onclick: () => { amount--; render(); } }, '−'),
                h('strong', { class: 'kf-n' }, `${amount}枚`),
                h('button', { class: 'btn', type: 'button', disabled: amount >= mine.coins, onclick: () => { amount++; render(); } }, '＋'),
              ),
              h('input', { type: 'range', class: 'kf-range', min: 0, max: mine.coins, value: amount, 'aria-label': '寄付する枚数', oninput: e => { amount = Number(e.target.value); render(); } }),
              h('div', { class: 'game-actions' },
                h('span', { class: 'small' }, `寄付すると手元は ${mine.coins - amount}枚`),
                h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'give', n: amount }) }, amount ? `${amount}枚 寄付する` : '今回は寄付しない'),
              ),
            )
          : v.phase === 'give' && v.myPledge !== null ? h('p', { class: 'small' }, `あなたは ${v.myPledge}枚 寄付すると決めました`) : null,
        v.phase === 'result' && me ? h('div', { class: 'game-actions' }, h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, '次のラウンドへ')) : null,
        v.phase === 'end'
          ? h('div', { class: 'result-box' },
              h('h3', {}, v.success ? `🎆 ${v.winners.map(nameOf).join('・')} さんの勝ち！` : '🌧️ お祭りは中止…全員の負け'),
              v.success && v.stingy.length ? h('p', { class: 'small' }, `🙅 寄付がいちばん少なかった ${v.stingy.map(nameOf).join('・')} さんは勝てません`) : null,
              h('ol', {}, v.players.slice().sort((a, b) => b.coins - a.coins).map(p => h('li', {}, `${p.name} — 手元 ${p.coins}枚・寄付 ${p.given}枚${p.wins ? `・${p.wins}勝` : ''}`))),
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一度遊ぶ') : null,
            )
          : null,
        v.history.length
          ? h('details', { class: 'kf-hist' },
              h('summary', { class: 'small' }, 'これまでの寄付'),
              h('table', { class: 'kf-table small' },
                h('tr', {}, h('th', {}, ''), v.history.map(x => h('th', {}, `${x.round}`)), h('th', {}, '計')),
                v.players.map(p => h('tr', {}, h('th', {}, p.name), v.history.map(x => h('td', {}, String(x.pledges[p.id]))), h('td', {}, String(p.given)))),
              ),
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
      const k = `${next.round}-${next.phase}`;
      if (k !== key) { amount = 0; key = k; }
      view = next;
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
