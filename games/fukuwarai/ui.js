// 福笑いの画面
import { h } from '../../js/util.js';
import { FACES, PARTS, ROUND_COUNTS } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '😆 福笑いの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '回数'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, rounds: Number(e.target.value) }) },
        ROUND_COUNTS.map(n => h('option', { value: n, selected: options.rounds === n }, `${n}回${n === 3 ? '（標準）' : ''}`)),
      ),
    ),
  );
}

const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, children = []) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  for (const c of children) if (c) e.appendChild(c);
  return e;
}

// 顔のりんかく（座標は 0〜100）
const OUTLINE = {
  otafuku: () => [
    el('ellipse', { cx: 50, cy: 54, rx: 38, ry: 40, fill: '#fff4e0', stroke: '#5a3a1a', 'stroke-width': 1.5 }),
    el('path', { d: 'M14 46 Q16 14 50 12 Q84 14 86 46 Q76 26 50 26 Q24 26 14 46 Z', fill: '#2b2b2b' }),
    el('ellipse', { cx: 26, cy: 64, rx: 7, ry: 4, fill: '#ffb3b3', opacity: 0.7 }),
    el('ellipse', { cx: 74, cy: 64, rx: 7, ry: 4, fill: '#ffb3b3', opacity: 0.7 }),
  ],
  neko: () => [
    el('path', { d: 'M16 40 L22 8 L42 26 Z M84 40 L78 8 L58 26 Z', fill: '#f2a65a', stroke: '#6b3f12', 'stroke-width': 1.5 }),
    el('ellipse', { cx: 50, cy: 56, rx: 40, ry: 36, fill: '#f2a65a', stroke: '#6b3f12', 'stroke-width': 1.5 }),
    el('ellipse', { cx: 50, cy: 70, rx: 20, ry: 14, fill: '#fff4e0' }),
    el('path', { d: 'M12 62 L30 64 M12 70 L30 68 M88 62 L70 64 M88 70 L70 68', stroke: '#6b3f12', 'stroke-width': 1 }),
  ],
  oni: () => [
    el('path', { d: 'M24 26 L18 4 L34 20 Z M76 26 L82 4 L66 20 Z', fill: '#fff4e0', stroke: '#5a3a1a', 'stroke-width': 1.5 }),
    el('ellipse', { cx: 50, cy: 54, rx: 38, ry: 40, fill: '#e5534b', stroke: '#5a1a1a', 'stroke-width': 1.5 }),
    el('path', { d: 'M14 40 Q18 16 50 16 Q82 16 86 40 Q80 26 70 26 Q60 22 50 26 Q40 22 30 26 Q20 26 14 40 Z', fill: '#3a2a1a' }),
  ],
  tako: () => [
    el('path', { d: 'M18 70 Q14 10 50 8 Q86 10 82 70 Z', fill: '#f26a4b', stroke: '#6b1f12', 'stroke-width': 1.5 }),
    el('path', { d: 'M18 70 Q14 92 26 90 Q30 78 36 92 Q44 80 50 94 Q56 80 64 92 Q70 78 74 90 Q86 92 82 70 Z', fill: '#f26a4b', stroke: '#6b1f12', 'stroke-width': 1.5 }),
    el('circle', { cx: 34, cy: 22, r: 3, fill: '#ffb39f' }), el('circle', { cx: 66, cy: 26, r: 2.5, fill: '#ffb39f' }),
  ],
};

// パーツの絵（中心 cx, cy）
function partEl(face, id, cx, cy) {
  const ink = face === 'oni' ? '#1a0a0a' : '#2b2b2b';
  switch (id) {
    case 'browR': case 'browL':
      return el('path', { d: `M${cx - 7} ${cy + 1.5} Q${cx} ${cy - 3} ${cx + 7} ${cy + 1.5}`, stroke: ink, 'stroke-width': face === 'oni' ? 3.5 : 2.2, fill: 'none', 'stroke-linecap': 'round' });
    case 'eyeR': case 'eyeL':
      return face === 'neko'
        ? el('g', {}, [el('ellipse', { cx, cy, rx: 5, ry: 6, fill: '#f2e14b', stroke: ink, 'stroke-width': 1 }), el('ellipse', { cx, cy, rx: 1.5, ry: 5, fill: ink })])
        : el('ellipse', { cx, cy, rx: face === 'oni' ? 5 : 3.5, ry: face === 'oni' ? 4 : 2.5, fill: ink });
    case 'nose':
      return face === 'neko'
        ? el('path', { d: `M${cx - 4} ${cy - 2} L${cx + 4} ${cy - 2} L${cx} ${cy + 3} Z`, fill: '#e85a8a' })
        : el('path', { d: `M${cx - 4} ${cy + 3} Q${cx} ${cy - 6} ${cx + 4} ${cy + 3}`, stroke: ink, 'stroke-width': 1.8, fill: face === 'oni' ? '#c23b33' : 'none' });
    case 'mouth':
      return face === 'tako'
        ? el('ellipse', { cx, cy, rx: 6, ry: 5, fill: '#c23b33', stroke: '#6b1f12', 'stroke-width': 1.5 })
        : el('path', { d: `M${cx - 9} ${cy - 2} Q${cx} ${cy + 7} ${cx + 9} ${cy - 2} Z`, fill: '#c23b33', stroke: ink, 'stroke-width': 1 });
    default: return null;
  }
}

function faceSvg(face, placed, { onPick = null, cls = '' } = {}) {
  const svg = el('svg', { viewBox: '0 0 100 100', class: 'fw-face ' + cls });
  for (const n of OUTLINE[face]()) svg.appendChild(n);
  if (placed) placed.forEach(([x, y], k) => svg.appendChild(partEl(face, PARTS[k].id, x * 100, y * 100)));
  if (onPick) {
    svg.addEventListener('click', e => {
      const r = svg.getBoundingClientRect();
      onPick((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    });
  }
  return svg;
}

export function createUI(root, api) {
  let view = null;
  let tapFx = null; // 押した場所に一瞬だけ出す印（何を置いたかは見せない）

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const placing = me && v.phase === 'place' && v.myCount < PARTS.length;

    let status;
    if (v.phase === 'end') status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);
    else if (v.phase === 'reveal') status = h('strong', {}, '😂 目かくしを取って、みんなの顔を見てみよう！');
    else if (placing) status = h('strong', {}, `🙈 目かくし中… 次は「${PARTS[v.myCount].label}」を置く場所を押そう（${v.myCount + 1}/${PARTS.length}）`);
    else if (me) status = h('span', {}, '置き終わりました。ほかの人を待っています');
    else status = h('span', {}, 'みんなが置いています');

    let main;
    if (v.phase === 'place') {
      const wrap = h('div', { class: 'fw-stage' });
      wrap.appendChild(faceSvg(v.face, null, {
        cls: placing ? 'can' : '',
        onPick: placing ? (x, y) => { tapFx = [x, y]; api.send({ type: 'place', x, y }); } : null,
      }));
      if (tapFx) {
        wrap.appendChild(h('span', { class: 'fw-tap', style: { left: `${tapFx[0] * 100}%`, top: `${tapFx[1] * 100}%` } }));
        tapFx = null;
      }
      main = h('div', {},
        h('div', { class: 'fw-parts' }, PARTS.map((p, k) => h('span', { class: 'fw-chip' + (k < v.myCount ? ' done' : k === v.myCount ? ' now' : '') }, p.label))),
        wrap,
        h('div', { class: 'small muted', style: { textAlign: 'center' } }, '右・左は顔から見た向き（見ている人から見ると、右まゆ・右目は左がわ）'),
      );
    } else {
      const answer = h('div', { class: 'fw-card answer' }, faceSvg(v.face, PARTS.map(p => v.target[p.id])), h('div', { class: 'small' }, `もとの「${v.faceName}」`));
      main = h('div', { class: 'fw-gallery' },
        v.players.map(p => h('div', { class: 'fw-card' + (p.id === me ? ' me' : '') },
          faceSvg(v.face, p.placed),
          h('div', { class: 'fw-name' }, p.name, p.bot ? ' 🤖' : ''),
          p.score ? h('div', { class: 'fw-score' }, `${p.score.sum}点`) : null,
        )),
        answer,
      );
    }

    const table = h('div', { class: 'seats' }, v.players.map(p => h('div', { class: 'seat' + (p.id === me ? ' me' : '') },
      h('div', { class: 'name' }, p.name, p.bot ? ' 🤖' : ''),
      h('div', { class: 'small' }, `合計 ${p.total}点`),
      v.phase === 'place' ? h('div', { class: 'small muted' }, p.count >= PARTS.length ? '✅ 置いた' : `🙈 ${p.count}/${PARTS.length}`) : null,
    )));

    const tail = v.phase === 'reveal'
      ? h('div', { class: 'game-actions' }, me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, v.round >= v.rounds ? '最終結果へ' : '次の顔へ') : null)
      : v.phase === 'end'
        ? h('div', { class: 'result-box' },
            h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
            h('ol', {}, v.players.slice().sort((a, b) => b.total - a.total).map(p => h('li', {}, `${p.name} — ${p.total}点${p.wins ? `・${p.wins}勝` : ''}`))),
            me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回') : null,
          )
        : null;

    root.replaceChildren(
      h('div', { class: 'table fw' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, v.phase === 'end' ? '最終結果' : `第${v.round}回 / 全${v.rounds}回・${v.faceName}`),
          h('span', { class: 'small muted' }, 'もとの場所に近いほど高い点'),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        main,
        tail,
        table,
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
