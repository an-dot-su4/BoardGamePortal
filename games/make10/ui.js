// 10をつくれ！の画面
import { h } from '../../js/util.js';
import { CPU_SPEEDS, ROUND_COUNTS, parse } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '➗ 10をつくれ！の設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '問題の数'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, rounds: Number(e.target.value) }) },
        ROUND_COUNTS.map(n => h('option', { value: n, selected: options.rounds === n }, `${n}問${n === 10 ? '（標準）' : ''}`)),
      ),
    ),
    h('div', { class: 'field' },
      h('label', {}, 'CPU の速さ'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, cpu: e.target.value }) },
        Object.entries(CPU_SPEEDS).map(([id, s]) => h('option', { value: id, selected: options.cpu === id }, s.label + (id === 'normal' ? '（標準）' : ''))),
      ),
    ),
  );
}

const OPS = [['+', '＋'], ['-', '−'], ['*', '×'], ['/', '÷'], ['(', '（'], [')', '）']];
const show = t => t.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−');

export function createUI(root, api) {
  let view = null;
  let tokens = []; // { d: 何番目の数字 } か { op }
  let key = '';

  const text = () => tokens.map(t => (t.op ?? String(view.nums[t.d]))).join('');
  const used = () => new Set(tokens.filter(t => t.d !== undefined).map(t => t.d));
  const canAnswer = () => view && view.me && view.phase === 'solve' && !view.out;

  function push(t) { if (!canAnswer()) return; tokens.push(t); render(); }
  function back() { tokens.pop(); render(); }
  function submit() {
    if (!canAnswer() || !tokens.length) return;
    api.send({ type: 'answer', expr: text() });
  }

  function onKey(e) {
    if (!canAnswer() || e.target.closest?.('input, textarea, select')) return;
    if (/^[0-9]$/.test(e.key)) {
      const u = used();
      const i = view.nums.findIndex((n, k) => String(n) === e.key && !u.has(k));
      if (i >= 0) { e.preventDefault(); push({ d: i }); }
      return;
    }
    const map = { '+': '+', '-': '-', '*': '*', x: '*', '/': '/', '(': '(', ')': ')' };
    if (map[e.key]) { e.preventDefault(); push({ op: map[e.key] }); return; }
    if (e.key === 'Backspace') { e.preventDefault(); back(); return; }
    if (e.key === 'Enter') { e.preventDefault(); submit(); }
  }
  document.addEventListener('keydown', onKey);

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const u = used();
    const ok = canAnswer();
    const t = text();
    const pre = t ? parse(t) : null;
    const allUsed = u.size === 4;
    let preview = '';
    if (pre && !pre.error) preview = `＝ ${pre.value[1] === 1 ? pre.value[0] : `${pre.value[0]}/${pre.value[1]}`}`;

    let status;
    if (v.phase === 'solve') {
      status = v.out === 'miss' ? h('strong', { class: 'm10-out' }, '❌ まちがえたので、この問題はお休み')
        : v.out === 'giveup' ? h('span', {}, '🏳️ 降参しました。ほかの人を待っています')
          : me ? h('strong', {}, '🟡 4つの数字を1回ずつ全部使って 10 を作ろう') : h('span', {}, '👀 観戦中です');
    } else if (v.phase === 'answer') {
      status = h('strong', {}, v.result.by ? `⭕ ${nameOf(v.result.by)} さんが正解！` : 'だれも作れませんでした');
    } else status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);

    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, v.phase === 'end' ? '終わり' : `第${v.round}問 / 全${v.totalRounds}`),
          h('span', { class: 'small muted' }, '＋ − × ÷ とかっこで 10 に'),
        ),
        v.phase !== 'end'
          ? h('div', { class: 'm10-nums' }, v.nums.map((n, i) => h(ok ? 'button' : 'span', {
              class: ['m10-num', u.has(i) && 'used'].filter(Boolean).join(' '), type: ok ? 'button' : null, disabled: ok ? u.has(i) : null,
              dataset: { i }, onclick: ok ? () => push({ d: i }) : null,
            }, String(n))))
          : null,
        h('div', { style: { margin: '6px 0 8px' } }, status),
        ok
          ? h('div', { class: 'result-box m10-pad' },
              h('div', { class: 'm10-expr' }, h('span', {}, t ? show(t) : h('span', { class: 'muted' }, 'ここに式ができる')), h('span', { class: ['m10-pre', pre && !pre.error && pre.value[0] === 10 && pre.value[1] === 1 && 'ten'].filter(Boolean).join(' ') }, preview)),
              h('div', { class: 'm10-ops' },
                OPS.map(([op, label]) => h('button', { class: 'btn', type: 'button', dataset: { op }, onclick: () => push({ op }) }, label)),
                h('button', { class: 'btn', type: 'button', disabled: !tokens.length, onclick: back }, '⌫'),
                h('button', { class: 'btn', type: 'button', disabled: !tokens.length, onclick: () => { tokens = []; render(); } }, 'けす'),
              ),
              h('div', { class: 'game-actions' },
                h('button', { class: 'btn primary', type: 'button', disabled: !allUsed, onclick: submit }, allUsed ? 'これで答える' : '数字を全部使おう'),
                h('button', { class: 'btn', type: 'button', onclick: () => api.send({ type: 'giveup' }) }, '🏳️ 降参'),
              ),
              h('div', { class: 'small muted' }, 'まちがえた式を出すと、その問題はお休み。パソコンはキーボードでも入力できる（Enter で答える）'),
            )
          : null,
        v.phase === 'answer'
          ? h('div', { class: 'result-box' },
              h('div', { class: 'm10-ans' }, `${v.result.by ? v.result.expr : v.result.example} ＝ 10`),
              v.result.by && v.result.example !== v.result.expr ? h('div', { class: 'small muted' }, `別の作り方の例: ${v.result.example}`) : null,
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, v.round >= v.totalRounds ? '結果を見る' : '次の問題へ') : null,
            )
          : null,
        v.phase === 'end'
          ? h('div', { class: 'result-box' },
              h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
              h('ol', {}, v.players.slice().sort((a, b) => b.score - a.score).map(p => h('li', {}, `${p.name} — ${p.score}点`))),
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回') : null,
            )
          : null,
        h('div', { class: 'seats' }, v.players.map(p =>
          h('div', { class: ['seat', p.id === me && 'me', p.out && v.phase === 'solve' && 'm10-dim'].filter(Boolean).join(' ') },
            h('div', { class: 'name' }, p.name, p.bot ? ' 🤖' : ''),
            h('div', { class: 'small' }, `${p.score}点`, p.out && v.phase === 'solve' ? (p.out === 'miss' ? ' ❌' : ' 🏳️') : ''),
            h('div', { class: 'small muted' }, p.wins ? `${p.wins}勝` : '　'),
          ),
        )),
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
      const k = `${next.games}-${next.round}`;
      if (k !== key || next.out || next.phase !== 'solve') { tokens = []; key = k; }
      view = next;
      render();
    },
    destroy() {
      document.removeEventListener('keydown', onKey);
      root.replaceChildren();
    },
  };
}
