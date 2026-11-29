// NGワードゲームの画面
// 入力欄は作り直すと書きかけの文字が消えるので、最初に1度だけ作り、ほかの部分だけ描き直す
import { h } from '../../js/util.js';
import { LIMITS } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '🤐 NGワードゲームの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '発言数（ここまで話したら、残っている人の勝ち）'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, limit: Number(e.target.value) }) },
        LIMITS.map(n => h('option', { value: n, selected: options.limit === n }, `${n}回${n === 60 ? '（標準）' : ''}`)),
      ),
    ),
  );
}

export function createUI(root, api) {
  let view = null;
  const top = h('div', {});
  const log = h('div', { class: 'ng-log', 'aria-live': 'polite' });
  const bottom = h('div', {});
  const input = h('input', { class: 'input ng-input', maxlength: 80, placeholder: 'お題について話そう（Enterで送信）', autocomplete: 'off', enterkeyhint: 'send' });
  const sendBtn = h('button', { class: 'btn primary', type: 'submit' }, '送信');
  const form = h('form', {
    class: 'ng-form',
    onsubmit: e => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      api.send({ type: 'say', text });
      input.value = '';
      input.focus();
    },
  }, input, sendBtn);
  root.replaceChildren(h('div', { class: 'table' }, top, log, form, bottom));

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const mine = v.players.find(p => p.id === me);
    const talking = v.phase === 'talk';

    top.replaceChildren(
      h('div', { class: 'row', style: { justifyContent: 'space-between' } },
        h('strong', {}, `第${v.games}回`),
        h('span', { class: 'small muted' }, `発言 ${v.count}/${v.limit}`),
      ),
      h('div', { class: 'result-box ng-topic' },
        h('span', { class: 'small muted' }, 'お題'),
        h('strong', {}, `「${v.topic}」`),
        talking && me ? h('button', { class: 'btn ng-topic-btn', type: 'button', onclick: () => api.send({ type: 'topic' }) }, '🔄 お題を変える') : null,
      ),
      h('div', { style: { margin: '6px 0' } },
        !talking ? h('strong', {}, v.winners.length ? `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！` : '全員アウト！')
          : mine?.out ? h('strong', {}, `💥 あなたはアウト（NGワード「${mine.word}」）。ほかの人に言わせよう！`)
            : me ? h('strong', {}, '🟡 自分の NGワード（？？？）を言わないように話そう。ほかの人の言葉は見えている')
              : h('span', {}, '👀 観戦中です（全員の NGワードが見えています）'),
      ),
      h('div', { class: 'seats' }, v.players.map(p =>
        h('div', { class: ['seat', p.id === me && 'me', p.out && 'ng-outseat'].filter(Boolean).join(' ') },
          h('div', { class: 'name' }, p.name, p.out ? ' 💥' : ''),
          h('div', { class: 'ng-word' }, p.word ? `NG: ${p.word}` : 'NG: ？？？'),
          h('div', { class: 'small muted' }, `${p.wins}勝`),
        ),
      )),
    );

    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    log.replaceChildren(...(v.msgs.length
      ? v.msgs.map(m => m.sys
          ? h('div', { class: 'ng-msg sys small muted' }, m.text)
          : h('div', { class: ['ng-msg', m.by === me && 'mine', m.hit && 'hit'].filter(Boolean).join(' ') },
              h('span', { class: 'ng-name' }, nameOf(m.by)),
              h('span', { class: 'ng-text' }, m.text),
              m.hit ? h('span', { class: 'ng-hit' }, `💥 アウト！（NGワード「${m.hit}」）`) : null,
            ))
      : [h('div', { class: 'small muted' }, 'まだだれも話していません。お題について話しはじめよう')]));
    if (atBottom || v.msgs.at(-1)?.by === me) log.scrollTop = log.scrollHeight;

    const canTalk = talking && !!me;
    input.disabled = !canTalk;
    sendBtn.disabled = !canTalk;
    form.hidden = !canTalk;

    bottom.replaceChildren(...[
      !talking
        ? h('div', { class: 'result-box' },
            h('h3', {}, v.winners.length ? `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！` : '全員アウト！'),
            h('ul', {}, v.players.map(p => h('li', {}, `${p.name} — NGワード「${p.word}」${p.out ? '（アウト）' : '（セーフ）'}`))),
            me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回（新しい言葉で）') : null,
          )
        : null,
      h('details', { style: { marginTop: '12px' } },
        h('summary', { class: 'small' }, 'ルール'),
        h('ol', { class: 'small' }, api.rules.map(r => h('li', {}, r))),
      ),
    ].filter(Boolean));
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
