// ダウトの画面
import { h } from '../../js/util.js';
import { RANK_LABEL, SUIT_MARK, cardLabel } from './logic.js';

const red = s => s === 'H' || s === 'D';
function cardEl(c, { onclick = null, sel = false, mini = false, cls = '' } = {}) {
  return h(onclick ? 'button' : 'span', {
    class: ['pcard', red(c.s) && 'red', sel && 'sel', mini && 'mini', cls].filter(Boolean).join(' '),
    type: onclick ? 'button' : null, onclick, dataset: { card: c.id }, 'aria-label': cardLabel(c),
  }, h('span', {}, RANK_LABEL[c.r]), h('span', { class: 'suit' }, SUIT_MARK[c.s]));
}

export function createUI(root, api) {
  let view = null;
  let sel = [];

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const myTurn = me && v.phase === 'play' && v.turn === me;
    const canDoubt = me && v.phase === 'play' && v.claim && v.claim.by !== me;
    const need = RANK_LABEL[v.need];

    let status;
    if (v.phase === 'end') status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);
    else if (myTurn) status = h('strong', {}, `🟡 あなたの番です。「${need}」だと言って1〜4枚出そう（うそでもよい）`);
    else status = h('span', {}, `${nameOf(v.turn)} さんが「${need}」を出す番です`);

    const r = v.reveal;
    const claimBox = h('div', { class: 'result-box dt-center' },
      h('div', { class: 'dt-pile' }, v.pileCount ? h('span', { class: 'pcard dt-back' }, '🂠') : h('span', { class: 'pcard dt-empty' }, ''), h('span', { class: 'small' }, `場 ${v.pileCount}枚`)),
      h('div', { class: 'dt-claim' },
        v.claim
          ? h('div', {}, h('strong', {}, `${nameOf(v.claim.by)} さん`), `が「${RANK_LABEL[v.claim.n]}」を ${v.claim.count}枚 出した`)
          : h('div', { class: 'small muted' }, 'いま出ている札はありません'),
        r ? h('div', { class: ['dt-reveal', r.lie ? 'lie' : 'true'].join(' ') },
              h('div', { class: 'small' }, `${nameOf(r.doubter)} さんの「ダウト！」→ 開くと…`),
              h('div', { class: 'dt-cards' }, r.cards.map(c => cardEl(c, { mini: true, cls: c.r === r.n ? '' : 'dt-liecard' }))),
              h('strong', {}, r.lie ? `うそ！ ${nameOf(r.loser)} さんが${r.took}枚引き取り` : `本当！ ${nameOf(r.loser)} さんが${r.took}枚引き取り`),
            )
          : null,
        canDoubt ? h('button', { class: 'btn dt-doubt', type: 'button', onclick: () => api.send({ type: 'doubt' }) }, '❗ ダウト！') : null,
      ),
    );

    let handBox;
    if (me) {
      handBox = h('div', {},
        h('strong', {}, `あなたの手札（${v.hand.length}枚）`),
        h('div', { class: 'hand' }, v.hand.map(c => cardEl(c, {
          onclick: myTurn ? () => { sel = sel.includes(c.id) ? sel.filter(x => x !== c.id) : sel.length < 4 ? [...sel, c.id] : sel; render(); } : null,
          sel: sel.includes(c.id),
          cls: c.r === v.need ? 'dt-match' : '',
        }))),
        myTurn
          ? h('div', { class: 'game-actions' },
              h('button', { class: 'btn primary', type: 'button', disabled: !sel.length, onclick: () => { const cards = sel; sel = []; api.send({ type: 'play', cards }); } }, sel.length ? `「${need}」だと言って ${sel.length}枚出す` : '出す札を選ぼう'),
              v.claim ? h('span', { class: 'small muted' }, '出すと、前の人の札は通ったことになる') : null,
            )
          : null,
      );
    } else handBox = h('p', { class: 'muted' }, '👀 観戦中です');

    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}戦`),
          h('span', { class: 'small muted' }, `次に出す数字は「${need}」`),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        h('div', { class: 'seats' }, v.players.map(p =>
          h('div', { class: ['seat', p.id === v.turn && 'turn', p.id === me && 'me'].filter(Boolean).join(' ') },
            h('div', { class: 'name' }, p.name, p.bot ? ' 🤖' : ''),
            h('div', { class: 'small' }, `🂠 ${p.count}枚`),
            h('div', { class: 'small muted' }, `${p.wins}勝`),
          ),
        )),
        claimBox,
        v.phase === 'end'
          ? h('div', { class: 'result-box' },
              h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
              h('ol', {}, v.players.slice().sort((a, b) => a.count - b.count).map(p => h('li', {}, `${p.name}（残り${p.count}枚）`))),
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一戦') : null,
            )
          : handBox,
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
      if (next.turn !== next.me) sel = [];
      const ids = new Set(next.hand.map(c => c.id));
      sel = sel.filter(id => ids.has(id));
      view = next;
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
