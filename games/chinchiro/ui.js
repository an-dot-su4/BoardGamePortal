// チンチロリンの画面
import { h } from '../../js/util.js';
import { LAPS, MAX_BET, TRIES, handName } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '🎲 チンチロリンの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '親を何周するか'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, laps: Number(e.target.value) }) },
        LAPS.map(n => h('option', { value: n, selected: options.laps === n }, `${n}周${n === 1 ? '（標準）' : ''}`)),
      ),
    ),
  );
}

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function die(v, { rolling = false, small = false } = {}) {
  if (!v) return h('span', { class: ['cc-die', 'blank', small && 'small'].filter(Boolean).join(' ') });
  return h('span', { class: ['cc-die', v === 1 && 'one', rolling && 'rolling', small && 'small'].filter(Boolean).join(' '), 'aria-label': `${v}の目` },
    Array.from({ length: 9 }, (_, i) => h('i', { class: PIPS[v].includes(i) ? 'pip' : '' })),
  );
}

const STRONG = new Set(['pinzoro', 'zoro', 'shigoro']);
const handClass = hd => (!hd ? '' : STRONG.has(hd.kind) ? 'strong' : hd.kind === 'hifumi' || hd.kind === 'none' ? 'bad' : '');

export function createUI(root, api) {
  let view = null;
  let seenSeq = null;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function render(rolling) {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const meP = v.players.find(p => p.id === me);
    const par = v.players.find(p => p.id === v.parent);
    const roller = v.players.find(p => p.id === v.roller);
    const iAmParent = me === v.parent;

    let status;
    if (v.phase === 'bet') status = me && !iAmParent && meP.bet === null ? h('strong', {}, '🪙 賭けるチップの枚数を選んでください') : h('span', {}, iAmParent ? 'あなたは親です。子が賭けるのを待っています' : 'ほかの子が賭けるのを待っています');
    else if (v.phase === 'roll') status = roller.id === me ? h('strong', {}, `🎲 あなたの番です。振ってください（${roller.tries}/${TRIES}回目まで）`) : h('span', {}, `${roller.name} さん${roller.id === v.parent ? '（親）' : ''}が振っています`);
    else if (v.phase === 'result') status = h('strong', {}, `第${v.round}回の結果`);
    else status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);

    // いま注目する人のサイコロ
    const focus = v.phase === 'roll' ? roller : v.phase === 'result' ? par : null;
    const stage = focus
      ? h('div', { class: 'result-box cc-stage' },
          h('div', { class: 'small muted' }, `${focus.name} さん${focus.id === v.parent ? '（親）' : '（子）'}`),
          h('div', { class: 'cc-dice' }, [0, 1, 2].map(k => die(focus.dice[k], { rolling: rolling && focus.id === v.roller }))),
          h('div', { class: 'cc-hand ' + handClass(focus.hand) }, focus.hand ? handName(focus.hand) : focus.tries ? `役なし（あと${TRIES - focus.tries}回）` : 'まだ振っていません'),
          v.phase === 'roll' && v.roller === me
            ? h('button', { class: 'btn primary cc-roll', type: 'button', onclick: () => api.send({ type: 'roll' }) }, `🎲 振る（${roller.tries + 1}回目）`)
            : null,
        )
      : null;

    const betPanel = v.phase === 'bet' && me && !iAmParent && meP.bet === null
      ? h('div', { class: 'result-box' },
          h('div', { class: 'small muted' }, `親は ${par.name} さん。勝てば賭けた分（強い役なら2〜5倍）がもらえ、負ければ払います`),
          h('div', { class: 'cc-bets' }, Array.from({ length: MAX_BET }, (_, k) => k + 1).map(n => h('button', { class: 'btn cc-bet', type: 'button', onclick: () => api.send({ type: 'bet', amount: n }) }, `${n}枚`))),
        )
      : null;

    const rows = h('div', { class: 'cc-rows' }, v.players.map(p => {
      const out = p.outcome;
      return h('div', { class: ['cc-row', p.id === v.roller && 'turn', p.id === me && 'me', p.id === v.parent && 'parent'].filter(Boolean).join(' ') },
        h('div', { class: 'cc-name' }, p.id === v.parent ? '👑親 ' : '', p.name, p.bot ? ' 🤖' : ''),
        h('div', { class: 'cc-chips' }, `🪙${p.chips}`),
        h('div', { class: 'small' }, p.id === v.parent ? '' : p.bet === null ? '…' : p.bet === 0 ? '✅ 賭けた' : `賭け ${p.bet}`),
        h('div', { class: 'cc-mini' }, p.dice.length ? p.dice.map(d => die(d, { small: true })) : ''),
        h('div', { class: 'small cc-hand-s ' + handClass(p.hand) }, p.hand ? handName(p.hand) : ''),
        h('div', { class: 'cc-out ' + (out > 0 ? 'win' : out < 0 ? 'lose' : '') }, out === null ? '' : out > 0 ? `+${out}` : out < 0 ? String(out) : '分け'),
      );
    }));

    const result = v.phase === 'result'
      ? h('div', { class: 'game-actions' }, me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, v.round >= v.totalRounds ? '最終結果へ' : '次の回へ') : null)
      : v.phase === 'end'
        ? h('div', { class: 'result-box' },
            h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
            h('ol', {}, v.players.slice().sort((a, b) => b.chips - a.chips).map(p => h('li', {}, `${p.name} — 🪙${p.chips}枚${p.wins ? `・${p.wins}勝` : ''}`))),
            me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回') : null,
          )
        : null;

    root.replaceChildren(
      h('div', { class: 'table cc' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, v.phase === 'end' ? '最終結果' : `第${v.round}回 / 全${v.totalRounds}回`),
          h('span', { class: 'small muted' }, `親 ${par.name}`),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        stage,
        betPanel,
        result,
        rows,
        h('div', { class: 'small muted cc-help' }, '強い順: ピンゾロ（1・1・1）5倍 ＞ ゾロ目 3倍 ＞ シゴロ（4・5・6）2倍 ＞ 目（6が強い）＞ 目なし ＞ ヒフミ（1・2・3）2倍負け'),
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
      const rolling = !reduce && seenSeq !== null && next.seq !== seenSeq;
      seenSeq = next.seq;
      view = next;
      render(rolling);
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
