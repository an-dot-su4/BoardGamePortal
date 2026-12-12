// おぼえてリレーの画面
import { h } from '../../js/util.js';
import { COLOR_COUNTS, LIVES } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '🚥 おぼえてリレーの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '色の数'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, colors: Number(e.target.value) }) },
        COLOR_COUNTS.map(n => h('option', { value: n, selected: options.colors === n }, `${n}色${n === 4 ? '（標準）' : '（むずかしい）'}`)),
      ),
    ),
  );
}

const PADS = [
  { name: 'あか', css: '#e53935', icon: '🍎' },
  { name: 'あお', css: '#1e88e5', icon: '🐳' },
  { name: 'きいろ', css: '#fdd835', icon: '⭐' },
  { name: 'みどり', css: '#43a047', icon: '🍀' },
  { name: 'むらさき', css: '#8e24aa', icon: '🍇' },
  { name: 'オレンジ', css: '#fb8c00', icon: '🍊' },
];
const ON_MS = 480, GAP_MS = 220;
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createUI(root, api) {
  let view = null;
  let lit = null; // いま光っているボタン
  let playing = false; // 光らせている途中
  let timers = [];
  let lastShow = null;
  let flash = null; // 押したボタンを少し光らせる

  const clear = () => { timers.forEach(clearTimeout); timers = []; };
  function play() {
    clear();
    const pat = view.pattern;
    playing = true;
    lit = null;
    render();
    const step = ON_MS + GAP_MS;
    pat.forEach((c, i) => {
      timers.push(setTimeout(() => { lit = c; render(); }, 500 + i * step));
      timers.push(setTimeout(() => { lit = null; render(); }, 500 + i * step + ON_MS));
    });
    timers.push(setTimeout(() => { playing = false; render(); }, 500 + pat.length * step));
  }

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const mine = v.players.find(p => p.id === me);
    const myAnswer = v.phase === 'input' && v.answerer === me;

    let status;
    if (v.phase === 'show') {
      status = playing ? h('strong', {}, '👀 光る順番をよく見て覚えよう…')
        : mine && !mine.ready ? h('strong', {}, '🟡 覚えたら「覚えた！」を押そう')
          : h('span', {}, `ほかの人を待っています（${v.players.filter(p => !p.ready).map(p => p.name).join('・')}）`);
    } else if (v.phase === 'input') {
      status = myAnswer ? h('strong', {}, `🟡 あなたの番！ ${v.pos + 1}つ目の色を押そう`) : h('span', {}, `${nameOf(v.answerer)} さんが ${v.pos + 1}つ目を答えています`);
    } else status = h('strong', {}, `おしまい！ チームの記録は ${v.cleared}個`);

    const cols = v.colors === 4 ? 2 : 3;
    const pads = h('div', { class: 'ob-pads', style: { gridTemplateColumns: `repeat(${cols}, 1fr)` } },
      PADS.slice(0, v.colors).map((p, i) => h(myAnswer ? 'button' : 'div', {
        class: ['ob-pad', (lit === i || flash === i) && 'on'].filter(Boolean).join(' '),
        style: { '--c': p.css, background: p.css },
        type: myAnswer ? 'button' : null, dataset: { color: i }, 'aria-label': p.name,
        onclick: myAnswer ? () => {
          flash = i; render();
          timers.push(setTimeout(() => { flash = null; render(); }, 200));
          api.send({ type: 'press', color: i });
        } : null,
      }, h('span', { class: 'ob-icon' }, p.icon), h('span', { class: 'ob-name' }, p.name))));

    // 何個目まで進んだか
    // 見る時間（並びが見えてよいとき）だけ、並びを data-pattern にも持たせる（ブラウザの通し確認で読む）
    const dots = h('div', { class: 'ob-dots', dataset: v.phase === 'show' ? { pattern: v.pattern.join(',') } : {} }, Array.from({ length: v.length }, (_, i) => {
      const c = v.phase === 'input' ? v.pattern[i] : undefined;
      return h('span', { class: ['ob-dot', c !== undefined && 'done', v.phase === 'input' && i === v.pos && 'now'].filter(Boolean).join(' '), style: c !== undefined ? { background: PADS[c].css } : null });
    }));

    const miss = v.miss && v.phase !== 'input'
      ? h('div', { class: 'small ob-miss' }, `💥 ${nameOf(v.miss.by)} さんが ${v.miss.pos + 1}つ目で ${PADS[v.miss.pressed].icon}${PADS[v.miss.pressed].name} を押した（正しくは ${PADS[v.miss.right].icon}${PADS[v.miss.right].name}）`)
      : null;

    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between', alignItems: 'center' } },
          h('strong', {}, `${v.length}個の並び`),
          h('span', {}, '❤️'.repeat(Math.max(0, v.lives)) + '🤍'.repeat(Math.max(0, LIVES - v.lives))),
        ),
        h('div', { class: 'small muted' }, `いまの記録 ${v.cleared}個・最高 ${v.best}個`),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        miss,
        dots,
        pads,
        v.phase === 'show' && mine
          ? h('div', { class: 'game-actions' },
              h('button', { class: 'btn primary', type: 'button', disabled: playing || mine.ready, onclick: () => api.send({ type: 'ready' }) }, mine.ready ? '✅ 覚えた' : '覚えた！'),
              h('button', { class: 'btn', type: 'button', disabled: playing, onclick: play }, '🔁 もう一度見る'),
            )
          : null,
        v.phase === 'end'
          ? h('div', { class: 'result-box' },
              h('h3', {}, `チームの記録 ${v.cleared}個（最高 ${v.best}個）`),
              h('div', { class: 'small' }, '最後の並び: ', v.pattern.map(c => PADS[c].icon).join(' ')),
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回') : null,
            )
          : null,
        h('div', { class: 'seats' }, v.players.map(p =>
          h('div', { class: ['seat', p.id === v.answerer && 'turn', p.id === me && 'me'].filter(Boolean).join(' ') },
            h('div', { class: 'name' }, p.name, p.bot ? ' 🤖' : ''),
            h('div', { class: 'small' }, v.phase === 'show' ? (p.ready ? '✅ 覚えた' : '👀 見ている') : p.id === v.answerer ? '✋ 答える番' : ''),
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
      view = next;
      if (next.phase === 'show' && next.showNo !== lastShow) {
        lastShow = next.showNo;
        if (reduced()) { playing = false; render(); } else play();
        return;
      }
      if (next.phase !== 'show') { clear(); playing = false; lit = null; }
      render();
    },
    destroy() {
      clear();
      root.replaceChildren();
    },
  };
}
