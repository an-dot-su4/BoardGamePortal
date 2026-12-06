// ルドーの画面（15×15 の十字形の盤）
import { h } from '../../js/util.js';
import { COLORS, GOAL, HOME_PATH, PATH, PIECE_COUNTS, SAFE, TRACK } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '🏁 ルドーの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '1人のコマの数'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, pieces: Number(e.target.value) }) },
        PIECE_COUNTS.map(n => h('option', { value: n, selected: options.pieces === n }, `${n}つ${n === 4 ? '（標準）' : '（短め）'}`)),
      ),
    ),
  );
}

const FACE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
// 巣（角の 6×6）の左上と、巣の中のコマの置き場所
const BASE_AT = [[0, 0], [0, 9], [9, 9], [9, 0]];
const BASE_SPOTS = [[1, 1], [1, 4], [4, 1], [4, 4]];
const key = (r, c) => `${r},${c}`;
// '#rrggbb' を白と混ぜる（amount は色の割合）
function tint(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const ch = sh => Math.round(((n >> sh) & 255) * amount + 255 * (1 - amount));
  return `rgb(${ch(16)} ${ch(8)} ${ch(0)})`;
}

// マスの種類（色・安全・スタートなど）は盤の形だけで決まる
const CELL_KIND = (() => {
  const m = {};
  BASE_AT.forEach(([r0, c0], color) => { for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) m[key(r0 + r, c0 + c)] = { base: color }; });
  PATH.forEach(([r, c], i) => { m[key(r, c)] = { track: i, safe: SAFE.includes(i), start: i % 13 === 0 ? i / 13 : null }; });
  HOME_PATH.forEach((cells, color) => cells.forEach(([r, c]) => { m[key(r, c)] = { lane: color }; }));
  for (let r = 6; r <= 8; r++) for (let c = 6; c <= 8; c++) m[key(r, c)] = { goal: true };
  return m;
})();

function cellOf(color, step, k) {
  if (step === -1) { const [r0, c0] = BASE_AT[color]; const [dr, dc] = BASE_SPOTS[k % 4]; return key(r0 + dr, c0 + dc); }
  if (step === GOAL) return key(7, 7);
  if (step >= TRACK - 1) return key(...HOME_PATH[color][step - (TRACK - 1)]);
  return key(...PATH[(step + color * 13) % TRACK]);
}

export function createUI(root, api) {
  let view = null;

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const mine = v.players.find(p => p.id === me);
    const myTurn = me && v.turn === me && v.phase !== 'end';
    const can = new Set(myTurn && v.phase === 'move' ? v.movable : []);

    // マスごとのコマ
    const at = {};
    for (const p of v.players) p.pieces.forEach((s, k) => { (at[cellOf(p.color, s, k)] ??= []).push({ p, k, s }); });
    const lastTo = v.last?.to !== undefined ? (() => { const p = v.players.find(x => x.id === v.last.by); return p ? cellOf(p.color, v.last.to, v.last.piece) : null; })() : null;

    const cells = [];
    for (let r = 0; r < 15; r++) for (let c = 0; c < 15; c++) {
      const kd = CELL_KIND[key(r, c)];
      if (r >= 6 && r <= 8 && c >= 6 && c <= 8 && !(r === 7 && c === 7)) { cells.push(h('div', { class: 'ld-cell goal' })); continue; }
      const here = at[key(r, c)] ?? [];
      const color = kd?.base ?? kd?.lane ?? kd?.start ?? null;
      const cls = ['ld-cell', kd?.base !== undefined && 'base', kd?.track !== undefined && 'track', kd?.lane !== undefined && 'lane', kd?.goal && 'goal center', kd?.safe && 'safe', !kd && 'empty', key(r, c) === lastTo && 'last'].filter(Boolean).join(' ');
      // 色のついたマス（巣・通路・スタート）は、色を白に混ぜた明るい色で塗る
      const mix = kd?.base !== undefined ? 0.45 : kd?.lane !== undefined ? 0.7 : 0.6;
      const style = color !== null && kd ? { background: tint(COLORS[color].css, mix) } : null;
      const myMovable = here.filter(x => x.p.id === me && can.has(x.k));
      const tokens = (kd?.goal ? v.players.map(p => ({ p, n: p.pieces.filter(s => s === GOAL).length })).filter(x => x.n) : here.map(x => ({ p: x.p, n: 1, x })));
      cells.push(h(myMovable.length ? 'button' : 'div', {
        class: cls + (myMovable.length ? ' can' : ''), style, type: myMovable.length ? 'button' : null,
        onclick: myMovable.length ? () => api.send({ type: 'move', piece: myMovable[0].k }) : null,
        dataset: { cell: key(r, c), ...(myMovable.length ? { piece: myMovable[0].k } : {}) },
        'aria-label': myMovable.length ? 'このコマを動かす' : null,
      },
        kd?.safe && !here.length ? h('span', { class: 'ld-star' }, '★') : null,
        tokens.length ? h('span', { class: 'ld-tokens' }, tokens.map(t => h('span', { class: 'ld-piece', style: { background: COLORS[t.p.color].css } }, kd?.goal ? String(t.n) : ''))) : null,
      ));
    }

    let status;
    if (v.phase === 'end') status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);
    else if (myTurn) status = h('strong', {}, v.phase === 'roll' ? '🟡 あなたの番です。サイコロを振ろう' : `🟡 ${v.dice} が出ました。光っているコマを選ぼう`);
    else status = h('span', {}, `${nameOf(v.turn)} さんの番です`);

    let lastText = '';
    if (v.last) {
      const who = nameOf(v.last.by);
      if (v.last.note === 'nomove') lastText = `${who} さんは ${v.last.dice}（動かせるコマなし）`;
      else if (v.last.note === 'three6') lastText = `${who} さんは 6 が3回続いて手番終わり`;
      else lastText = `${who} さんが ${v.last.dice} で${v.last.from === -1 ? 'コマを出した' : '進めた'}${v.last.captured ? '・💥巣へ戻した' : ''}${v.last.to === GOAL ? '・🏁ゴール' : ''}`;
    }

    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, 'ルドー'),
          h('span', { class: 'small muted' }, lastText),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        h('div', { class: 'seats' }, v.players.map(p =>
          h('div', { class: ['seat', p.id === v.turn && 'turn', p.id === me && 'me'].filter(Boolean).join(' ') },
            h('div', { class: 'name' }, h('span', { class: 'ld-dot', style: { background: COLORS[p.color].css } }), p.name, p.bot ? ' 🤖' : ''),
            h('div', { class: 'small' }, `🏁 ${p.pieces.filter(s => s === GOAL).length}/${v.total}・巣 ${p.pieces.filter(s => s === -1).length}`),
            h('div', { class: 'small muted' }, `${COLORS[p.color].name}${p.wins ? `・${p.wins}勝` : ''}`),
          ),
        )),
        h('div', { class: 'ld-bar' },
          h('span', { class: 'ld-dice', 'aria-label': v.dice ? `サイコロ ${v.dice}` : 'まだ振っていない' }, v.dice ? FACE[v.dice] : '🎲'),
          myTurn && v.phase === 'roll' ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'roll' }) }, 'サイコロを振る') : null,
          myTurn && v.phase === 'move'
            ? h('span', { class: 'ld-picks' }, mine.pieces.map((s, k) => can.has(k)
                ? h('button', { class: 'btn', type: 'button', onclick: () => api.send({ type: 'move', piece: k }) }, s === -1 ? `コマ${k + 1}を出す` : `コマ${k + 1}（あと${GOAL - s}）`)
                : null))
            : null,
        ),
        h('div', { class: 'ld-board' }, cells),
        v.phase === 'end'
          ? h('div', { class: 'result-box' },
              h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一度遊ぶ') : null,
            )
          : null,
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
