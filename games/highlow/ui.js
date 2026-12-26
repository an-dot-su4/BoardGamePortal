// ハイ＆ローの画面
import { h } from '../../js/util.js';
import { LABEL, ROUND_COUNTS, gainOf, rankOf } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '⬆️ ハイ＆ローの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '回数'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, rounds: Number(e.target.value) }) },
        ROUND_COUNTS.map(n => h('option', { value: n, selected: options.rounds === n }, `${n}回${n === 5 ? '（標準）' : ''}`)),
      ),
    ),
  );
}

const MARK = { S: '♠', H: '♥', D: '♦', C: '♣' };
const red = id => id[0] === 'H' || id[0] === 'D';
const cardEl = (id, cls = '') => h('span', { class: ['pcard', red(id) && 'red', cls].filter(Boolean).join(' ') }, h('span', {}, LABEL(rankOf(id))), h('span', { class: 'suit' }, MARK[id[0]]));
const CHOICE = { high: '⬆ 高い', low: '⬇ 低い', bank: '🏠 降りる' };
const STATE = { in: '', banked: '🏠 降りた', bust: '💥 はずれ' };

export function createUI(root, api) {
  let view = null;

  function render() {
    const v = view;
    const me = v.me;
    const meP = v.players.find(p => p.id === me);
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const n = v.current;
    const canChoose = meP && v.phase === 'guess' && meP.state === 'in';

    let status;
    if (v.phase === 'end') status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);
    else if (v.phase === 'roundEnd') status = h('strong', {}, `第${v.round}回おわり`);
    else if (canChoose && !v.myChoice) status = h('strong', {}, `次の札は ${LABEL(n)} より高い？ 低い？ それとも降りる？`);
    else if (canChoose) status = h('span', {}, `「${CHOICE[v.myChoice]}」を選んだ。ほかの人を待っています（変えられる）`);
    else status = h('span', {}, 'この回は休み。ほかの人を見守ろう');

    const higher = Object.entries(v.remaining).filter(([r]) => Number(r) > n).reduce((s, [, c]) => s + c, 0);
    const lower = Object.entries(v.remaining).filter(([r]) => Number(r) < n).reduce((s, [, c]) => s + c, 0);
    const same = v.remaining[n] ?? 0;

    const stage = h('div', { class: 'result-box hl-stage' },
      h('div', { class: 'hl-row' }, v.row.slice(0, -1).slice(-6).map(id => cardEl(id, 'mini')), cardEl(v.row[v.row.length - 1], 'hl-big')),
      h('div', { class: 'small muted' }, `山札 ${v.deckCount}枚（${LABEL(n)}より上 ${higher}枚・下 ${lower}枚・同じ ${same}枚）`),
    );

    const buttons = canChoose
      ? h('div', { class: 'game-actions hl-choices' }, ['high', 'low', 'bank'].map(c => {
          const gain = c === 'bank' ? null : gainOf(n, c);
          return h('button', {
            class: ['btn', 'hl-' + c, v.myChoice === c && 'on'].filter(Boolean).join(' '),
            type: 'button',
            disabled: gain === 0,
            onclick: () => api.send({ type: 'choose', choice: c }),
          }, CHOICE[c], h('span', { class: 'hl-gain' }, c === 'bank' ? ` ${meP.pot}点もらう` : gain ? ` 当たれば+${gain}` : ''));
        }))
      : null;

    const lf = v.lastFlip;
    const rows = h('div', { class: 'hl-rows' }, v.players.map(p => {
      const res = lf?.results?.[p.id];
      return h('div', { class: ['hl-player', p.id === me && 'me', p.state !== 'in' && 'out'].filter(Boolean).join(' ') },
        h('div', { class: 'hl-name' }, p.name, p.bot ? ' 🤖' : ''),
        h('div', { class: 'hl-total' }, `${p.total}点`),
        h('div', { class: 'hl-pot' }, p.state === 'in' ? `たまり ${p.pot}` : p.state === 'banked' ? `+${p.roundGain}` : ''),
        h('div', { class: 'small hl-st' }, p.state !== 'in' ? STATE[p.state] : v.phase === 'guess' ? (p.chose ? '✅' : '🤔') : ''),
        h('div', { class: 'small hl-res ' + (res === 'bust' ? 'bad' : res?.startsWith?.('+') ? 'good' : '') }, lf?.choice?.[p.id] ? `${CHOICE[lf.choice[p.id]].split(' ')[0]} ${res === 'bust' ? 'はずれ' : res === 'same' ? '同じ数' : res ?? ''}` : ''),
      );
    }));

    const tail = v.phase === 'roundEnd'
      ? h('div', { class: 'game-actions' }, me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, v.round >= v.rounds ? '最終結果へ' : '次の回へ') : null)
      : v.phase === 'end'
        ? h('div', { class: 'result-box' },
            h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
            h('ol', {}, v.players.slice().sort((a, b) => b.total - a.total).map(p => h('li', {}, `${p.name} — ${p.total}点${p.wins ? `・${p.wins}勝` : ''}`))),
            me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回') : null,
          )
        : null;

    root.replaceChildren(
      h('div', { class: 'table hl' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, v.phase === 'end' ? '最終結果' : `第${v.round}回 / 全${v.rounds}回`),
          h('span', { class: 'small muted' }, '当てにくい予想ほど点が大きい'),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        stage,
        buttons,
        tail,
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
      view = next;
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
