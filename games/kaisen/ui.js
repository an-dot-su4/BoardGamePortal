// 海戦ゲームの画面
import { h } from '../../js/util.js';
import { SIZE, FLEET, cellName } from './logic.js';

const MARK = { m: '・', w: '', h: '💥', s: '🔥' };

export function createUI(root, api) {
  let view = null;
  let sel = null; // 見ている相手の海

  function grid(p, { clickable, own, last }) {
    const shipAt = new Map();
    for (const s of p.ships ?? []) for (const x of s.cells) shipAt.set(x, s);
    const cells = [h('div', { class: 'ks-head' }, '')];
    for (let c = 0; c < SIZE; c++) cells.push(h('div', { class: 'ks-head' }, 'ABCDEFGHIJ'[c]));
    for (let r = 0; r < SIZE; r++) {
      cells.push(h('div', { class: 'ks-head' }, String(r + 1)));
      for (let c = 0; c < SIZE; c++) {
        const i = r * SIZE + c;
        const st = p.board[i];
        const cls = ['ks-cell'];
        if (st) cls.push('ks-' + st);
        if (shipAt.has(i)) cls.push('ks-ship');
        if (last && last.target === p.id && last.cell === i) cls.push('ks-last');
        const can = clickable && st === null;
        if (can) cls.push('can');
        cells.push(h('button', {
          class: cls.join(' '),
          type: 'button',
          disabled: !can,
          title: cellName(i),
          dataset: { cell: String(i) },
          onclick: can ? () => api.send({ type: 'fire', target: p.id, cell: i }) : null,
        }, st ? MARK[st] : ''));
      }
    }
    return h('div', { class: 'ks-grid' + (own ? ' own' : '') }, cells);
  }

  function fleetLine(p) {
    const sunk = p.sunk.slice();
    return h('span', { class: 'ks-fleet' }, FLEET.map(len => {
      const k = sunk.indexOf(len);
      const isSunk = k >= 0;
      if (isSunk) sunk.splice(k, 1);
      return h('span', { class: 'ks-ship-icon' + (isSunk ? ' sunk' : ''), title: `長さ${len}${isSunk ? '（撃沈）' : ''}` }, '■'.repeat(len));
    }));
  }

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const mine = v.players.find(p => p.id === me);
    const myTurn = me && v.phase === 'play' && v.turn === me;

    let status;
    if (v.phase === 'place') status = mine && !mine.ready ? h('strong', {}, '⚓ 船の置き方を決めて「これでOK」を押してください') : h('span', {}, 'ほかの人が船を並べるのを待っています');
    else if (v.phase === 'end') status = h('strong', {}, `🏆 ${nameOf(v.winner)} さんの勝ち！`);
    else if (myTurn) status = h('strong', {}, '🎯 あなたの番です。相手の海のマスを撃ってください');
    else if (mine && !mine.alive) status = h('span', {}, `☠️ あなたの船は全部沈みました。${nameOf(v.turn)} さんの番です`);
    else status = h('span', {}, `${nameOf(v.turn)} さんが狙っています`);

    let body;
    if (v.phase === 'place') {
      body = h('div', {},
        mine ? h('div', { class: 'result-box ks-mine' },
          h('div', { class: 'small' }, 'あなたの海（ほかの人には見えません）'),
          grid(mine, { own: true }),
          h('div', { class: 'game-actions' },
            mine.ready
              ? h('button', { class: 'btn', type: 'button', onclick: () => api.send({ type: 'unready' }) }, '取り消す')
              : [
                  h('button', { class: 'btn', type: 'button', onclick: () => api.send({ type: 'shuffle' }) }, '🔀 並べ直す'),
                  h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'ready' }) }, 'これでOK'),
                ],
          ),
        ) : null,
        h('div', { class: 'small muted' }, '準備: ', v.players.map(p => `${p.name}${p.ready ? '✅' : '…'}`).join('　')),
      );
    } else {
      const choices = v.players.filter(p => p.id !== me && (v.phase === 'end' || p.alive));
      if (!choices.some(p => p.id === sel)) {
        const wounded = choices.find(p => p.board.includes('h'));
        sel = (v.last && v.last.by === me && choices.some(p => p.id === v.last.target) ? v.last.target : null) ?? wounded?.id ?? choices[0]?.id ?? null;
      }
      const target = v.players.find(p => p.id === sel);
      body = h('div', {},
        h('div', { class: 'ks-tabs' }, v.players.filter(p => p.id !== me).map(p => h('button', {
          class: ['ks-tab', p.id === sel && 'on', !p.alive && 'dead', p.id === v.turn && 'turn'].filter(Boolean).join(' '),
          type: 'button',
          disabled: !choices.some(c => c.id === p.id),
          onclick: () => { sel = p.id; render(); },
        }, `${p.alive ? '' : '☠️'}${p.name}${p.bot ? '🤖' : ''}`, h('span', { class: 'small' }, ` 残り${p.left}`)))),
        target ? h('div', { class: 'result-box ks-target' },
          h('div', { class: 'row', style: { justifyContent: 'space-between' } },
            h('strong', {}, `${target.name} さんの海`),
            fleetLine(target),
          ),
          grid(target, { clickable: myTurn && target.alive, last: v.last }),
        ) : null,
        mine ? h('div', { class: 'result-box ks-mine' },
          h('div', { class: 'row', style: { justifyContent: 'space-between' } },
            h('strong', {}, mine.alive ? 'あなたの海' : 'あなたの海（全滅）'),
            fleetLine(mine),
          ),
          grid(mine, { own: true, last: v.last }),
        ) : null,
      );
    }

    const ranking = v.phase === 'end'
      ? h('div', { class: 'result-box' },
          h('h3', {}, `🏆 ${nameOf(v.winner)} さんの勝ち！`),
          h('ol', {}, v.players.slice().sort((a, b) => (b.out === -1 ? 99 : b.out) - (a.out === -1 ? 99 : a.out))
            .map(p => h('li', {}, `${p.name} — ${p.alive ? '生き残り' : '全滅'}・撃った数 ${p.shots}${p.wins ? `・${p.wins}勝` : ''}`))),
          me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回') : null,
        )
      : null;

    root.replaceChildren(
      h('div', { class: 'table ks' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}戦`),
          h('span', { class: 'small muted' }, v.last ? `直前: ${nameOf(v.last.by)} → ${nameOf(v.last.target)} ${cellName(v.last.cell)} ${v.last.result === 'miss' ? 'はずれ' : v.last.result === 'hit' ? '命中' : '撃沈'}` : ''),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        ranking,
        body,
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
