// スピードの画面
import { h } from '../../js/util.js';
import { RANK_LABEL, SPEEDS, SUIT_MARK, fits, rankOf } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '⚡ スピードの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, 'CPUの速さ'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, cpu: e.target.value }) },
        Object.entries(SPEEDS).map(([v, t]) => h('option', { value: v, selected: options.cpu === v }, t)),
      ),
    ),
  );
}

const red = id => id[0] === 'H' || id[0] === 'D';
function cardEl(id, { onclick = null, cls = '', big = false } = {}) {
  if (!id) return h('span', { class: 'pcard sp-empty' + (big ? ' sp-big' : '') });
  return h(onclick ? 'button' : 'span', {
    class: ['pcard', red(id) && 'red', big && 'sp-big', cls].filter(Boolean).join(' '),
    type: onclick ? 'button' : null, onclick, dataset: { card: id },
  }, h('span', {}, RANK_LABEL[rankOf(id)]), h('span', { class: 'suit' }, SUIT_MARK[id[0]]));
}

export function createUI(root, api) {
  let view = null;
  let sel = null; // 選んでいる手元の札の位置

  function play(slot, pile) {
    sel = null;
    api.send({ type: 'play', slot, pile });
  }

  function render() {
    const v = view;
    const me = v.me;
    const meP = v.players.find(p => p.id === me);
    const others = v.players.filter(p => p.id !== me);
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const playing = v.phase === 'play' && meP;
    if (sel !== null && (!playing || !meP.field[sel])) sel = null;

    let status;
    if (v.phase === 'ready') status = meP && !meP.ready ? h('strong', {}, '準備ができたら「せーの」を押してください') : h('span', {}, '相手の「せーの」を待っています');
    else if (v.phase === 'end') status = h('strong', {}, v.winner ? `🏆 ${nameOf(v.winner)} さんの勝ち！` : '引き分け');
    else if (v.stalled) status = h('strong', {}, '😮 2人とも出せない！「めくる」を押そう');
    else status = h('span', {}, sel !== null ? '出す台を選んでください' : '数字が1つちがう札を、どちらかの台へ（Kの次はA）');

    const seatLine = p => h('div', { class: 'sp-seat' + (p.id === me ? ' me' : '') },
      h('strong', {}, p.name, p.bot ? ' 🤖' : ''),
      h('span', { class: 'small' }, `のこり ${p.left}枚（山 ${p.deck}）`),
      h('span', { class: 'small muted' }, `${p.wins}勝`),
      v.phase === 'ready' ? h('span', { class: 'small' }, p.ready ? '✅' : '…') : null,
    );

    const oppBox = others.map(p => h('div', { class: 'sp-side opp' },
      seatLine(p),
      h('div', { class: 'sp-field' }, p.field.map(c => cardEl(c, { cls: 'sp-opp' }))),
    ));

    const selCard = sel !== null ? meP.field[sel] : null;
    const piles = h('div', { class: 'sp-center' }, [0, 1].map(k => {
      const t = v.piles[k];
      const ok = selCard && fits(selCard, t);
      const isLast = v.last && v.last.pile === k;
      return h('div', { class: 'sp-pile-wrap' },
        ok
          ? h('button', { class: 'sp-pile can', type: 'button', onclick: () => play(sel, k), dataset: { pile: String(k) } }, cardEl(t, { big: true, cls: isLast ? 'sp-new' : '' }))
          : h('div', { class: 'sp-pile', dataset: { pile: String(k) } }, cardEl(t, { big: true, cls: isLast ? 'sp-new' : '' })),
        h('div', { class: 'small muted' }, `${v.pileCounts[k]}枚`),
      );
    }));

    const actions = h('div', { class: 'game-actions sp-actions' },
      v.phase === 'ready' && meP && !meP.ready ? h('button', { class: 'btn primary sp-go', type: 'button', onclick: () => api.send({ type: 'ready' }) }, 'せーの！') : null,
      playing && v.stalled ? h('button', { class: 'btn primary sp-flip', type: 'button', onclick: () => api.send({ type: 'flip' }) }, '🔄 めくる') : null,
      v.phase === 'end' && me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回（色を交代）') : null,
    );

    const mine = meP
      ? h('div', { class: 'sp-side mine' },
          h('div', { class: 'sp-field' }, meP.field.map((c, slot) => {
            if (!c) return cardEl(null);
            const fitPiles = [0, 1].filter(k => fits(c, v.piles[k]));
            const can = playing && fitPiles.length > 0;
            return cardEl(c, {
              cls: [can && 'sp-ok', sel === slot && 'sel'].filter(Boolean).join(' '),
              onclick: playing ? () => {
                if (fitPiles.length === 1) play(slot, fitPiles[0]);
                else if (fitPiles.length === 2) { sel = sel === slot ? null : slot; render(); }
                else api.toast('その札はいまは出せません');
              } : null,
            });
          })),
          seatLine(meP),
        )
      : null;

    root.replaceChildren(
      h('div', { class: 'table sp' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}局`),
          h('span', { class: 'small muted' }, v.flips ? `めくり ${v.flips}回` : ''),
        ),
        oppBox,
        h('div', { class: 'sp-status' }, status),
        piles,
        actions,
        mine ?? h('p', { class: 'muted' }, '👀 観戦中です'),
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
