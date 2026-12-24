// かくしたのはだれ？の画面
import { h } from '../../js/util.js';
import { CATS, CARD_NAME } from './logic.js';

const MEMO = ['', '✕', '❓', '⭕'];

export function createUI(root, api) {
  let view = null;
  let pick = { who: null, where: null, what: null };
  let memo = {}; // 札ごとの自分用メモ（この画面の中だけ）
  let memoGame = 0;
  let confirmAccuse = false;

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const myTurn = me && v.phase === 'turn' && v.turn === me;
    const iShow = me && v.phase === 'show' && v.pending?.refuter === me;
    const meP = v.players.find(p => p.id === me);
    if (v.games !== memoGame) { memo = {}; memoGame = v.games; pick = { who: null, where: null, what: null }; }

    let status;
    if (v.phase === 'end') status = h('strong', {}, v.winner ? `🏆 ${nameOf(v.winner)} さんの勝ち！` : '全員はずれでした');
    else if (iShow) status = h('strong', {}, `🤫 ${nameOf(v.pending.asker)} さんに見せる札を1枚選んでください`);
    else if (v.phase === 'show') status = h('span', {}, `${nameOf(v.pending.refuter)} さんが見せる札を選んでいます`);
    else if (myTurn) status = h('strong', {}, meP.out ? '' : '🔍 あなたの番です。だれ・どこ・なにを選んで推理しよう');
    else status = h('span', {}, `${nameOf(v.turn)} さんの番です`);

    const myCards = new Set(v.hand ?? []);
    const seenFrom = Object.fromEntries(v.seen.map(s => [s.card, s.from]));

    // 推理する札を選ぶ
    const picker = myTurn
      ? h('div', { class: 'result-box nz-picker' },
          CATS.map(cat => h('div', { class: 'nz-cat' },
            h('strong', {}, cat.label),
            h('div', { class: 'nz-opts' }, cat.cards.map(([id, label]) => h('button', {
              class: ['btn', 'nz-opt', pick[cat.id] === id && 'on', (myCards.has(id) || seenFrom[id]) && 'known'].filter(Boolean).join(' '),
              type: 'button',
              dataset: { card: id },
              onclick: () => { pick = { ...pick, [cat.id]: id }; confirmAccuse = false; render(); },
            }, label))),
          )),
          h('div', { class: 'game-actions' },
            h('button', { class: 'btn primary', type: 'button', disabled: !pick.who || !pick.where || !pick.what, onclick: () => api.send({ type: 'ask', ask: pick }) }, '🔍 推理する'),
            confirmAccuse
              ? h('button', { class: 'btn nz-accuse', type: 'button', onclick: () => { confirmAccuse = false; api.send({ type: 'accuse', ask: pick }); } }, '⚖️ 本当に告発する（外れたらもう勝てない）')
              : h('button', { class: 'btn nz-accuse', type: 'button', disabled: !pick.who || !pick.where || !pick.what, onclick: () => { confirmAccuse = true; render(); } }, '⚖️ 告発する'),
          ),
          h('div', { class: 'small muted' }, '色の薄い札は、自分が持っているか見せてもらった札（答えではない）'),
        )
      : null;

    const showBox = iShow
      ? h('div', { class: 'result-box' },
          h('div', {}, `${nameOf(v.pending.asker)} さんの推理: `, Object.values(v.pending.ask).map(c => CARD_NAME[c]).join('・')),
          h('div', { class: 'nz-opts' }, Object.values(v.pending.ask).filter(c => myCards.has(c)).map(c => h('button', { class: 'btn primary', type: 'button', dataset: { card: c }, onclick: () => api.send({ type: 'show', card: c }) }, `${CARD_NAME[c]} を見せる`))),
        )
      : null;

    const answerBox = v.phase === 'end'
      ? h('div', { class: 'result-box' },
          h('h3', {}, v.winner ? `🏆 ${nameOf(v.winner)} さんの勝ち！` : '全員はずれ'),
          h('div', { class: 'nz-answer' }, '答え: ', CATS.map(c => h('span', { class: 'nz-card ans' }, CARD_NAME[v.answer[c.id]]))),
          me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回') : null,
        )
      : null;

    // メモ帳
    const notebook = me
      ? h('div', { class: 'result-box nz-note' },
          h('strong', {}, '📒 推理メモ'), h('span', { class: 'small muted' }, '（押すと ✕→❓→⭕ と変わる。自分だけに見える）'),
          h('div', { class: 'nz-grid' }, CATS.map(cat => h('div', { class: 'nz-col' },
            h('div', { class: 'small muted' }, cat.label),
            cat.cards.map(([id, label]) => {
              const auto = myCards.has(id) ? '手札' : seenFrom[id] ? `👀${nameOf(seenFrom[id])}` : null;
              return h('button', {
                class: ['nz-memo', auto && 'auto', memo[id] === 2 && 'q', memo[id] === 3 && 'yes'].filter(Boolean).join(' '),
                type: 'button',
                disabled: !!auto,
                onclick: () => { memo[id] = ((memo[id] ?? 0) + 1) % MEMO.length; render(); },
              }, h('span', { class: 'nz-name' }, label), h('span', { class: 'nz-mark' }, auto ?? MEMO[memo[id] ?? 0]));
            }),
          ))),
        )
      : null;

    const hist = h('div', { class: 'nz-hist' }, v.history.slice().reverse().slice(0, 12).map(hh => h('div', { class: 'small' },
      `🔍 ${nameOf(hh.asker)}: ${Object.values(hh.ask).map(c => CARD_NAME[c]).join('・')} → `,
      hh.passes.length ? `${hh.passes.map(nameOf).join('・')} なし、` : '',
      hh.refuter ? `${nameOf(hh.refuter)} が見せた` : 'だれも持っていない！',
      hh.shown ? h('strong', { class: 'nz-shown' }, `（${CARD_NAME[hh.shown]}）`) : '',
    )));

    root.replaceChildren(
      h('div', { class: 'table nz' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}戦`),
          h('span', { class: 'small muted' }, 'だれが・どこに・なにを隠した？'),
        ),
        h('div', { class: 'seats' }, v.players.map(p => h('div', { class: ['seat', p.id === v.turn && 'turn', p.id === me && 'me'].filter(Boolean).join(' ') },
          h('div', { class: 'name' }, p.name, p.bot ? ' 🤖' : ''),
          h('div', { class: 'small' }, `札 ${p.count}枚${p.out ? '・❌告発失敗' : ''}`),
          p.wins ? h('div', { class: 'small muted' }, `${p.wins}勝`) : null,
        ))),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        answerBox,
        showBox,
        picker,
        me ? h('div', {}, h('strong', {}, 'あなたの札（答えではない）'), h('div', { class: 'nz-hand' }, (v.hand ?? []).map(c => h('span', { class: 'nz-card' }, CARD_NAME[c])))) : null,
        notebook,
        hist,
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
      if (view && view.turn !== next.turn) confirmAccuse = false;
      view = next;
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
