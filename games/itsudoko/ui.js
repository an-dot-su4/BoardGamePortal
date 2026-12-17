// いつどこで作文の画面
import { h } from '../../js/util.js';
import { PARTS, MAX_LEN, ROUND_COUNTS, WORDS } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '📝 いつどこで作文の設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '回数'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, rounds: Number(e.target.value) }) },
        ROUND_COUNTS.map(n => h('option', { value: n, selected: options.rounds === n }, `${n}回${n === 3 ? '（標準）' : ''}`)),
      ),
    ),
  );
}

export function createUI(root, api) {
  let view = null;
  let form = null; // 書きかけの言葉が消えないよう、回ごとに1度だけ作る
  let formKey = '';
  let picked = null; // 投票で選んでいる文

  function makeForm(key) {
    const inputs = {};
    const send = () => {
      const a = { type: 'write' };
      for (const p of PARTS) a[p.id] = inputs[p.id].value;
      api.send(a);
    };
    form = h('form', { class: 'result-box id-form', onsubmit: e => { e.preventDefault(); send(); } },
      PARTS.map(p => {
        inputs[p.id] = h('input', { class: 'input', name: p.id, maxLength: MAX_LEN, placeholder: `例: ${p.example}`, autocomplete: 'off' });
        return h('label', { class: 'id-field' },
          h('span', { class: 'id-label' }, p.label),
          inputs[p.id],
          h('button', { class: 'btn id-omakase', type: 'button', title: 'おまかせで入れる', onclick: () => {
            const list = WORDS[p.id];
            inputs[p.id].value = list[Math.floor(Math.random() * list.length)];
          } }, '🎲'),
        );
      }),
      h('div', { class: 'small muted' }, '「で」「が」まで書くと文がきれいにつながります。🎲はおまかせ'),
      h('div', { class: 'game-actions' }, h('button', { class: 'btn primary', type: 'submit' }, 'これで出す')),
    );
    formKey = key;
  }

  function sentence(s, i, { clickable, chosen, mine }) {
    const v = view;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    return h(clickable ? 'button' : 'div', {
      class: ['id-sentence', chosen && 'chosen', mine && 'mine', s.votes ? 'voted' : ''].filter(Boolean).join(' '),
      type: clickable ? 'button' : undefined,
      dataset: { index: String(i) },
      onclick: clickable ? () => { picked = i; render(); } : null,
    },
      h('div', { class: 'id-text' }, s.parts.map((w, k) => h('span', { class: 'id-part' }, w))),
      s.authors ? h('div', { class: 'small id-authors' },
        s.parts.map((_, k) => `${PARTS[k].label}: ${nameOf(s.authors[k])}`).join('・'),
      ) : null,
      s.votes !== null && s.votes !== undefined ? h('div', { class: 'id-votes' }, s.votes ? `👍 ${s.votes}票（${s.voters.map(nameOf).join('・')}）` : '0票') : null,
    );
  }

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const meP = v.players.find(p => p.id === me);

    let status, main = null;
    if (v.phase === 'write') {
      if (me && !v.myEntry) {
        status = h('strong', {}, '✏️ 4つの言葉をこっそり書いてください');
        const key = `${v.games}-${v.round}`;
        if (!form || formKey !== key) makeForm(key);
        main = form;
      } else {
        status = h('span', {}, 'ほかの人が書くのを待っています');
        main = v.myEntry ? h('div', { class: 'result-box small' }, 'あなたの言葉: ', PARTS.map(p => v.myEntry[p.id]).join('　')) : null;
      }
    } else if (v.phase === 'vote') {
      const done = v.myVote !== null;
      status = me && !done ? h('strong', {}, '👍 いちばん面白い文を選んで投票してください') : h('span', {}, 'ほかの人の投票を待っています');
      main = h('div', {},
        h('div', { class: 'id-list' }, v.sentences.map((s, i) => sentence(s, i, { clickable: me && !done, chosen: (done ? v.myVote : picked) === i }))),
        me && !done ? h('div', { class: 'game-actions' },
          h('button', { class: 'btn primary', type: 'button', disabled: picked === null, onclick: () => api.send({ type: 'vote', index: picked }) }, picked === null ? '文を選んでください' : 'この文に投票'),
        ) : null,
      );
    } else if (v.phase === 'result') {
      status = h('strong', {}, `📣 第${v.round}回の結果`);
      const order = v.sentences.map((s, i) => i).sort((a, b) => v.sentences[b].votes - v.sentences[a].votes);
      main = h('div', {},
        h('div', { class: 'id-list' }, order.map(i => sentence(v.sentences[i], i, { mine: v.sentences[i].authors.includes(me) }))),
        me ? h('div', { class: 'game-actions' }, h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, v.round >= v.rounds ? '最終結果へ' : '次の回へ')) : null,
      );
    } else {
      status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);
      main = h('div', { class: 'result-box' },
        h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
        h('ol', {}, v.players.slice().sort((a, b) => b.score - a.score).map(p => h('li', {}, `${p.name} — ${p.score}点${p.wins ? `・${p.wins}勝` : ''}`))),
        h('div', { class: 'small' }, '各回のいちばん:'),
        h('ul', { class: 'small' }, v.history.map(x => h('li', {}, `第${x.round}回「${x.text}」（${x.votes}票）`))),
        me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回') : null,
      );
    }
    if (v.phase !== 'vote') picked = null;

    const board = h('div', { class: 'seats id-scores' }, v.players.map(p => h('div', { class: 'seat' + (p.id === me ? ' me' : '') },
      h('div', {}, h('strong', {}, p.name), p.bot ? ' 🤖' : ''),
      h('div', { class: 'small' }, `${p.score}点`, p.gained ? h('span', { class: 'id-gain' }, ` +${p.gained}`) : ''),
      h('div', { class: 'small muted' }, v.phase === 'write' ? (p.wrote ? '✅ 書いた' : '✏️ 書いている') : v.phase === 'vote' ? (p.voted ? '✅ 投票した' : '🤔 考え中') : ''),
    )));

    root.replaceChildren(
      h('div', { class: 'table id' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, v.phase === 'end' ? '最終結果' : `第${v.round}回 / 全${v.rounds}回`),
          meP ? h('span', { class: 'small muted' }, `あなた ${meP.score}点`) : '',
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        main ?? h('span'),
        board,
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
