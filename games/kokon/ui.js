// 古今東西ゲームの画面
import { h } from '../../js/util.js';
import { MAX_LEN, ROUND_COUNTS } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '🗣️ 古今東西ゲームの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '回数（お題の数）'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, rounds: Number(e.target.value) }) },
        ROUND_COUNTS.map(n => h('option', { value: n, selected: options.rounds === n }, `${n}回${n === 3 ? '（標準）' : ''}`)),
      ),
    ),
  );
}

export function createUI(root, api) {
  let view = null;
  // 書きかけの言葉が消えないよう、入力欄は1つを使い回す
  const input = h('input', { class: 'input ko-input', maxLength: MAX_LEN, placeholder: 'お題に合う言葉', autocomplete: 'off' });
  const form = h('form', { class: 'ko-form', onsubmit: e => { e.preventDefault(); if (input.value.trim()) { api.send({ type: 'say', word: input.value }); input.value = ''; } } },
    input,
    h('button', { class: 'btn primary', type: 'submit' }, '言う'),
    h('button', { class: 'btn ko-pass', type: 'button', onclick: () => api.send({ type: 'pass' }) }, 'パス（抜ける）'),
  );

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const meP = v.players.find(p => p.id === me);
    const mySay = me && v.phase === 'say' && v.turn === me;
    const myVote = me && v.phase === 'vote' && v.pending.by !== me && !v.pending.myVote;

    let status;
    if (v.phase === 'end') status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);
    else if (v.phase === 'roundEnd') status = h('strong', {}, v.roundWinner ? `🎉 ${nameOf(v.roundWinner)} さんがこの回の勝ち！` : 'この回は勝ちなし');
    else if (mySay) status = h('strong', {}, '🗣️ あなたの番！ お題に合う言葉を書こう');
    else if (myVote) status = h('strong', {}, `「${v.pending.word}」はお題に合ってる？`);
    else if (v.phase === 'vote') status = h('span', {}, `${nameOf(v.pending.by)} さんの「${v.pending.word}」をみんなが判定中（${v.pending.voted.length}人）`);
    else status = h('span', {}, `${nameOf(v.turn)} さんが考えています${meP && !meP.alive ? '（あなたはこの回は抜けています）' : ''}`);

    const themeBox = h('div', { class: 'result-box ko-theme' },
      h('div', { class: 'small muted' }, `第${v.round}回 / 全${v.rounds}回 のお題`),
      h('div', { class: 'ko-title' }, `古今東西「${v.theme}」`),
    );

    const voteBox = myVote
      ? h('div', { class: 'result-box ko-vote' },
          h('div', { class: 'ko-word' }, `${nameOf(v.pending.by)}: 「${v.pending.word}」`),
          h('div', { class: 'game-actions' },
            h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'vote', value: 'ok' }) }, '⭕ OK'),
            h('button', { class: 'btn ko-ng', type: 'button', onclick: () => api.send({ type: 'vote', value: 'ng' }) }, '❌ だめ'),
          ),
        )
      : null;

    const used = h('div', { class: 'ko-used' }, v.used.length
      ? v.used.map(u => h('span', { class: 'ko-chip' }, u.word, h('span', { class: 'small muted' }, ` ${nameOf(u.by)}`)))
      : h('span', { class: 'small muted' }, 'まだ何も出ていません'));

    const tail = v.phase === 'roundEnd'
      ? h('div', { class: 'game-actions' }, me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, v.round >= v.rounds ? '最終結果へ' : '次のお題へ') : null)
      : v.phase === 'end'
        ? h('div', { class: 'result-box' },
            h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
            h('ol', {}, v.players.slice().sort((a, b) => b.score - a.score).map(p => h('li', {}, `${p.name} — ${p.score}点${p.wins ? `・${p.wins}勝` : ''}`))),
            me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回') : null,
          )
        : null;

    root.replaceChildren(
      h('div', { class: 'table ko' },
        themeBox,
        h('div', { style: { margin: '6px 0 8px' } }, status),
        mySay ? form : null,
        voteBox,
        tail,
        h('div', { class: 'seats' }, v.players.map(p => h('div', { class: ['seat', p.id === v.turn && v.phase === 'say' && 'turn', p.id === me && 'me', !p.alive && 'ko-out'].filter(Boolean).join(' ') },
          h('div', { class: 'name' }, p.name, p.bot ? ' 🤖' : ''),
          h('div', { class: 'small' }, `${p.score}点・${p.alive ? '🙂 のこり' : '💥 抜けた'}`),
        ))),
        h('div', { class: 'small muted' }, '出た言葉:'),
        used,
        h('details', { style: { marginTop: '12px' } },
          h('summary', { class: 'small' }, 'ルール'),
          h('ol', { class: 'small' }, api.rules.map(r => h('li', {}, r))),
        ),
        h('div', { class: 'log', style: { marginTop: '8px' } }, v.log.slice().reverse().map(l => h('div', { class: 'small muted' }, l))),
      ),
    );
    // チャットなどほかの入力中は奪わない。タッチ端末ではキーボードが勝手に出ないようにする
    if (mySay && (!document.activeElement || document.activeElement === document.body) && !matchMedia('(pointer: coarse)').matches) input.focus();
  }

  return {
    update(next) {
      if (view && (next.round !== view.round || next.games !== view.games)) input.value = '';
      view = next;
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
