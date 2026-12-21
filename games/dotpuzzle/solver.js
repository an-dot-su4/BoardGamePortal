// ヒントだけで1行・1列ずつ確定させていく解き方（人がふつうに解く手順と同じ）
// line: 各マス 1=塗る 0=塗らない -1=まだわからない
export function clueOf(cells) {
  const out = [];
  let run = 0;
  for (const c of cells) {
    if (c) run++;
    else if (run) { out.push(run); run = 0; }
  }
  if (run) out.push(run);
  return out;
}

// その行で、ヒントに合う置き方すべてに共通するマスを返す（矛盾していれば null）
export function solveLine(clue, line) {
  const n = line.length;
  const canFill = new Array(n).fill(false);
  const canEmpty = new Array(n).fill(false);
  const memo = new Map();
  // place(i, k): 位置 i から k 番目以降のかたまりを置けるか。置けるなら canFill/canEmpty に印をつける
  function place(i, k) {
    const key = i * 64 + k;
    if (memo.has(key)) return memo.get(key);
    let ok = false;
    if (k === clue.length) {
      ok = true;
      for (let j = i; j < n; j++) if (line[j] === 1) { ok = false; break; }
      if (ok) for (let j = i; j < n; j++) canEmpty[j] = true;
      memo.set(key, ok);
      return ok;
    }
    const len = clue[k];
    for (let s = i; s + len <= n; s++) {
      // s より前（i..s-1）は空白
      if (s > i && line[s - 1] === 1) break;
      let fits = true;
      for (let j = s; j < s + len; j++) if (line[j] === 0) { fits = false; break; }
      if (!fits) continue;
      const end = s + len;
      if (end < n && line[end] === 1) continue;
      const next = end < n ? end + 1 : end;
      if (place(next, k + 1)) {
        ok = true;
        for (let j = i; j < s; j++) canEmpty[j] = true;
        for (let j = s; j < end; j++) canFill[j] = true;
        if (end < n) canEmpty[end] = true;
      }
    }
    memo.set(key, ok);
    return ok;
  }
  if (!place(0, 0)) return null;
  return line.map((c, j) => (c !== -1 ? c : canFill[j] && !canEmpty[j] ? 1 : !canFill[j] && canEmpty[j] ? 0 : -1));
}

// 盤全体を解けるところまで解く。grid は w*h の配列（1/0/-1）
export function solveGrid(rowClues, colClues, grid) {
  const h = rowClues.length, w = colClues.length;
  const g = grid.slice();
  let changed = true;
  while (changed) {
    changed = false;
    for (let r = 0; r < h; r++) {
      const line = g.slice(r * w, r * w + w);
      const res = solveLine(rowClues[r], line);
      if (!res) return null;
      for (let c = 0; c < w; c++) if (line[c] !== res[c]) { g[r * w + c] = res[c]; changed = true; }
    }
    for (let c = 0; c < w; c++) {
      const line = Array.from({ length: h }, (_, r) => g[r * w + c]);
      const res = solveLine(colClues[c], line);
      if (!res) return null;
      for (let r = 0; r < h; r++) if (line[r] !== res[r]) { g[r * w + c] = res[r]; changed = true; }
    }
  }
  return g;
}

export function cluesOf(solution, w, h) {
  const rows = Array.from({ length: h }, (_, r) => clueOf(solution.slice(r * w, r * w + w)));
  const cols = Array.from({ length: w }, (_, c) => clueOf(Array.from({ length: h }, (_, r) => solution[r * w + c])));
  return { rows, cols };
}

export function solvable(solution, w, h) {
  const { rows, cols } = cluesOf(solution, w, h);
  const res = solveGrid(rows, cols, new Array(w * h).fill(-1));
  return !!res && res.every((x, i) => x === solution[i]);
}
