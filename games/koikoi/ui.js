// こいこいの画面
import { h } from '../../js/util.js';
import { CARD, MONTHS, TYPE_LABEL } from './cards.js';
import { ROUND_COUNTS } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '🎴 こいこいの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '何か月やるか'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, rounds: Number(e.target.value) }) },
        ROUND_COUNTS.map(n => h('option', { value: n, selected: options.rounds === n }, `${n}か月${n === 6 ? '（標準）' : ''}`)),
      ),
    ),
  );
}

function cardEl(id, { onclick = null, cls = '', mini = false } = {}) {
  const c = CARD[id];
  const mo = MONTHS[c.m];
  return h(onclick ? 'button' : 'span', {
    class: ['kk-card', `t-${c.type}`, c.tag === 'aka' && 'aka', c.tag === 'ao' && 'ao', mini && 'mini', cls].filter(Boolean).join(' '),
    type: onclick ? 'button' : null, onclick, dataset: { card: id }, title: `${mo.name}（${c.m}月）・${c.name}`,
    style: { background: `linear-gradient(170deg, #fffaf0 0 38%, ${mo.color} 38%)` },
  },
    h('span', { class: 'kk-month' }, mini ? String(c.m) : `${c.m}月 ${mo.name}`),
    h('span', { class: 'kk-mark' }, c.mark || mo.icon),
    mini ? null : h('span', { class: 'kk-type' }, TYPE_LABEL[c.type]),
  );
}

const back = () => h('span', { class: 'kk-card back mini' });

export function createUI(root, api) {
  let view = null;
  let sel = null; // 2枚合わせられるときに選んだ手札

  function render() {
    const v = view;
    const me = v.me;
    const meP = v.players.find(p => p.id === me);
    const opp = v.players.find(p => p.id !== me) ?? v.players[1];
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const myTurn = me && v.turn === me;
    const playing = myTurn && v.phase === 'play';
    if (sel && (!playing || !v.hand.includes(sel))) sel = null;
    const monthOf = id => CARD[id].m;
    const matches = id => v.field.filter(f => monthOf(f) === monthOf(id));

    let status;
    if (v.phase === 'end') status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);
    else if (v.phase === 'result') status = h('strong', {}, v.result.winner ? `🎉 ${nameOf(v.result.winner)} さんが上がり（${v.result.points}点）` : '流れ（点なし）');
    else if (v.phase === 'koikoi') status = myTurn ? h('strong', {}, '✨ 役ができた！「こいこい」で続けるか「勝負」で上がるか') : h('span', {}, `${nameOf(v.turn)} さんが こいこい か 勝負 か考えています`);
    else if (playing) status = h('strong', {}, sel ? '合わせる場の札を選んでください' : '🎴 あなたの番です。手札を1枚出してください（同じ月の札が取れる）');
    else status = h('span', {}, `${nameOf(v.turn)} さんの番です`);

    const takenBox = p => h('div', { class: 'kk-taken' },
      ['hikari', 'tane', 'tan', 'kasu'].map(t => {
        const cs = p.taken.filter(id => CARD[id].type === t);
        return cs.length ? h('div', { class: 'kk-group' }, h('span', { class: 'small muted' }, `${TYPE_LABEL[t]}${cs.length}`), cs.map(id => cardEl(id, { mini: true }))) : null;
      }),
      p.yaku.length ? h('div', { class: 'kk-yaku' }, p.yaku.map(([n, pt]) => `${n} ${pt}点`).join('・')) : null,
    );

    const seatHead = p => h('div', { class: 'kk-head' },
      h('strong', {}, p.name, p.bot ? ' 🤖' : '', p.id === v.turn && v.phase !== 'result' && v.phase !== 'end' ? ' 👈' : ''),
      h('span', { class: 'small' }, `合計 ${p.score}点`),
      p.koi ? h('span', { class: 'kk-koi' }, `こいこい×${p.koi}`) : null,
    );

    const oppBox = h('div', { class: 'result-box kk-side' },
      seatHead(opp),
      h('div', { class: 'kk-backs' }, Array.from({ length: opp.handCount }, back)),
      takenBox(opp),
    );

    const fieldBox = h('div', { class: 'kk-field-wrap' },
      h('div', { class: 'small muted' }, `場（山札 ${v.deckCount}枚）`),
      h('div', { class: 'kk-field' }, v.field.map(id => {
        const can = sel && monthOf(id) === monthOf(sel);
        return cardEl(id, {
          cls: [can && 'can', v.last && v.last.got.includes(id) && 'new'].filter(Boolean).join(' '),
          onclick: can ? () => { const card = sel; sel = null; api.send({ type: 'play', card, target: id }); } : null,
        });
      })),
      v.last ? h('div', { class: 'small muted kk-last' },
        `${nameOf(v.last.by)}: 出した `, cardEl(v.last.played, { mini: true }),
        v.last.drawn ? [' めくった ', cardEl(v.last.drawn, { mini: true })] : null,
        v.last.got.length ? ` → ${v.last.got.length}枚取った` : ' → 取れず',
      ) : null,
    );

    const koiBox = v.phase === 'koikoi' && myTurn
      ? h('div', { class: 'result-box kk-koibox' },
          h('div', {}, '役: ', meP.yaku.map(([n, pt]) => `${n} ${pt}点`).join('・')),
          h('div', { class: 'game-actions' },
            h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'stop' }) }, '🎉 勝負（ここで上がる）'),
            h('button', { class: 'btn kk-koibtn', type: 'button', onclick: () => api.send({ type: 'koi' }) }, '🔥 こいこい（続ける）'),
          ),
          h('div', { class: 'small muted' }, '続けると役を増やせるが、先に相手が上がると相手の点が2倍になる'),
        )
      : null;

    const resultBox = (v.phase === 'result' || v.phase === 'end')
      ? h('div', { class: 'result-box' },
          v.phase === 'end' ? h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`) : null,
          v.result?.winner ? h('div', {}, `${nameOf(v.result.winner)}: `, v.result.yaku.map(([n, pt]) => `${n} ${pt}点`).join('・'), v.result.mult.length ? `（${v.result.mult.join('・')}）` : '', ` → ${v.result.points}点`) : v.result ? h('div', {}, '流れ') : null,
          h('div', { class: 'small' }, v.players.map(p => `${p.name} ${p.score}点`).join('　')),
          me && v.phase === 'result' ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, v.round >= v.rounds ? '最終結果へ' : '次の月へ') : null,
          me && v.phase === 'end' ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回') : null,
        )
      : null;

    const myBox = meP
      ? h('div', { class: 'result-box kk-side mine' },
          seatHead(meP),
          h('div', { class: 'kk-hand' }, (v.hand ?? []).map(id => {
            const m = matches(id);
            return cardEl(id, {
              cls: [playing && m.length && 'ok', sel === id && 'sel'].filter(Boolean).join(' '),
              onclick: playing ? () => {
                if (m.length === 2) { sel = sel === id ? null : id; render(); } else api.send({ type: 'play', card: id });
              } : null,
            });
          })),
          takenBox(meP),
        )
      : h('div', { class: 'result-box kk-side' }, seatHead(v.players[0]), takenBox(v.players[0]));

    root.replaceChildren(
      h('div', { class: 'table kk' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, v.phase === 'end' ? '最終結果' : `第${v.round}月 / 全${v.rounds}か月`),
          h('span', { class: 'small muted' }, '同じ月の札を合わせて取る'),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        oppBox,
        fieldBox,
        koiBox,
        resultBox,
        myBox,
        h('details', { style: { marginTop: '12px' } },
          h('summary', { class: 'small' }, 'ルールと役'),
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
