// ゴーフィッシュの画面
import { h } from '../../js/util.js';
import { RANK_LABEL, SUIT_MARK, cardLabel } from './logic.js';

const red = s => s === 'H' || s === 'D';
function cardEl(c, { onclick = null, sel = false } = {}) {
  return h(onclick ? 'button' : 'span', {
    class: ['pcard', red(c.s) && 'red', sel && 'sel'].filter(Boolean).join(' '),
    type: onclick ? 'button' : null, onclick, dataset: { card: c.id, rank: c.r }, 'aria-label': cardLabel(c),
  }, h('span', {}, RANK_LABEL[c.r]), h('span', { class: 'suit' }, SUIT_MARK[c.s]));
}

export function createUI(root, api) {
  let view = null;
  let rank = null;
  let target = null;

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const myTurn = me && v.phase === 'play' && v.turn === me;
    if (rank !== null && !v.hand.some(c => c.r === rank)) rank = null;
    const others = v.players.filter(p => p.id !== me);
    if (myTurn && target === null && others.length === 1) target = others[0].id;

    let status;
    if (v.phase === 'end') status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);
    else if (myTurn) status = h('strong', {}, '🟡 あなたの番です。たずねる数字（自分の札）と、たずねる相手を選ぼう');
    else status = h('span', {}, `${nameOf(v.turn)} さんがたずねる番です`);

    const L = v.last;
    const lastBox = L
      ? h('div', { class: ['result-box gf-last', L.got ? 'hit' : 'miss'].join(' ') },
          h('div', {}, h('strong', {}, nameOf(L.by)), ` 「${nameOf(L.target)} さん、`, h('strong', { class: 'gf-rank' }, RANK_LABEL[L.rank]), ' ある？」'),
          h('div', { class: 'gf-answer' }, L.got ? `👍 ${L.got}枚わたした` : L.lucky ? '🐟 ゴーフィッシュ！ …引いたらその数字！ もう一度' : L.fished ? '🐟 ゴーフィッシュ！（うみから1枚）' : '🐟 ゴーフィッシュ！（うみは空っぽ）'),
        )
      : null;

    const seats = h('div', { class: 'seats' }, v.players.map(p => {
      const pick = myTurn && p.id !== me;
      return h(pick ? 'button' : 'div', {
        class: ['seat', 'gf-seat', p.id === v.turn && 'turn', p.id === me && 'me', pick && 'pick', target === p.id && 'chosen'].filter(Boolean).join(' '),
        type: pick ? 'button' : null, onclick: pick ? () => { target = p.id; render(); } : null, dataset: { player: p.id },
      },
        h('div', { class: 'name' }, p.name, p.bot ? ' 🤖' : ''),
        h('div', { class: 'small' }, `🂠 ${p.count}枚・📚 ${p.books.length}`),
        p.books.length ? h('div', { class: 'gf-books' }, p.books.map(r => h('span', { class: 'gf-book' }, RANK_LABEL[r]))) : null,
        p.id !== me && p.known.length ? h('div', { class: 'small muted' }, `たずねた: ${p.known.map(r => RANK_LABEL[r]).join(' ')}`) : null,
      );
    }));

    let handBox;
    if (me) {
      handBox = h('div', {},
        h('strong', {}, `あなたの手札（${v.hand.length}枚）`),
        h('div', { class: 'hand' }, v.hand.map(c => cardEl(c, { onclick: myTurn ? () => { rank = c.r; render(); } : null, sel: rank === c.r }))),
        myTurn
          ? h('div', { class: 'game-actions' },
              h('button', { class: 'btn primary', type: 'button', disabled: rank === null || target === null, onclick: () => { const a = { type: 'ask', target, rank }; api.send(a); } },
                rank !== null && target !== null ? `${nameOf(target)} さんに「${RANK_LABEL[rank]}」をたずねる` : rank === null ? 'たずねる数字の札を選ぼう' : 'たずねる相手（上の席）を選ぼう'),
            )
          : null,
      );
    } else handBox = h('p', { class: 'muted' }, '👀 観戦中です');

    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}戦`),
          h('span', { class: 'small muted' }, `🌊 うみ ${v.poolCount}枚`),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        seats,
        lastBox,
        v.phase === 'end'
          ? h('div', { class: 'result-box' },
              h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
              h('ol', {}, v.players.slice().sort((a, b) => b.books.length - a.books.length).map(p => h('li', {}, `${p.name} — ブック${p.books.length}つ`))),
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
      if (next.turn !== next.me) { rank = null; target = null; }
      view = next;
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
