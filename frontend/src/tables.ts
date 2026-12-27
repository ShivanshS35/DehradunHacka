/** Reads tables by their drawn lines, so everything inside one box stays together, however the text wraps. */

export type Piece = { text: string; x: number; y: number; w: number; h: number };      // y is the middle of the text
export type Line = { x0: number; y0: number; x1: number; y1: number };                  // level or upright
export type Box = { text: string; x0: number; y0: number; x1: number; y1: number };

/** Sorts text into the boxes drawn around it. Text outside any box is returned as `loose`. */
export function boxUp(pieces: Piece[], lines: Line[]): { boxes: Box[]; loose: Piece[] } {
  const level = lines.filter(l => Math.abs(l.y1 - l.y0) <= 2 && l.x1 - l.x0 > 4).sort((a, b) => a.y0 - b.y0);
  const upright = lines.filter(l => Math.abs(l.x1 - l.x0) <= 2 && l.y1 - l.y0 > 4).sort((a, b) => a.x0 - b.x0);
  const found = new Map<string, { box: Box; pieces: Piece[] }>(), loose: Piece[] = [];
  const slack = 3;
  for (const p of pieces) {
    const cx = p.x + p.w / 2, cy = p.y;
    const beside = upright.filter(l => l.y0 - slack <= cy && cy <= l.y1 + slack), around = level.filter(l => l.x0 - slack <= cx && cx <= l.x1 + slack);
    const left = beside.findLast(l => l.x0 <= cx), right = beside.find(l => l.x0 > cx), top = around.findLast(l => l.y0 <= cy), bottom = around.find(l => l.y0 > cy);
    if (!left || !right || !top || !bottom) { loose.push(p); continue; }
    const key = [left.x0, right.x0, top.y0, bottom.y0].map(n => Math.round(n / 3)).join();
    const at = found.get(key);
    if (at) at.pieces.push(p); else found.set(key, { box: { text: "", x0: left.x0, x1: right.x0, y0: top.y0, y1: bottom.y0 }, pieces: [p] });
  }
  return { loose, boxes: [...found.values()].map(({ box, pieces }) => ({ ...box, text: flow(pieces) })) };
}

/** Every box the lines make, with or without text in it. */
export function cells(lines: Line[]): Omit<Box, "text">[] {
  const level = lines.filter(l => l.x1 - l.x0 > l.y1 - l.y0).sort((a, b) => a.y0 - b.y0), upright = lines.filter(l => l.x1 - l.x0 <= l.y1 - l.y0).sort((a, b) => a.x0 - b.x0);
  // A screenshot often ends partway through a box: where several lines stop together at the edge, close it off.
  const shut = (ends: number[], pick: (all: number[]) => number, near: number[], make: (at: number) => Line, list: Line[]) => {
    const at = pick(ends);
    if (ends.filter(e => Math.abs(e - at) <= 12).length >= 3 && !near.some(n => Math.abs(n - at) <= 14)) list.push(make(at));
  };
  if (upright.length > 2 && level.length > 2) {
    const x0 = upright[0].x0, x1 = upright.at(-1)!.x0, y0 = Math.min(...level.map(l => l.y0)), y1 = Math.max(...level.map(l => l.y0));
    shut(upright.map(l => l.y1), all => Math.max(...all), level.map(l => l.y0), y => ({ x0, x1, y0: y, y1: y }), level);
    shut(upright.map(l => l.y0), all => Math.min(...all), level.map(l => l.y0), y => ({ x0, x1, y0: y, y1: y }), level);
    shut(level.map(l => l.x1), all => Math.max(...all), upright.map(l => l.x0), x => ({ x0: x, x1: x, y0, y1 }), upright);
    shut(level.map(l => l.x0), all => Math.min(...all), upright.map(l => l.x0), x => ({ x0: x, x1: x, y0, y1 }), upright);
    level.sort((a, b) => a.y0 - b.y0); upright.sort((a, b) => a.x0 - b.x0);
  }
  const marks = (at: number[]) => at.sort((a, b) => a - b).filter((n, i) => !i || n - at[i - 1] > 8);
  const xs = marks(upright.map(l => l.x0)), ys = marks(level.map(l => l.y0));
  if (xs.length * ys.length > 30_000) return [];
  const out = new Map<string, Omit<Box, "text">>();
  for (let i = 1; i < ys.length; i++) for (let j = 1; j < xs.length; j++) {
    const cx = (xs[j - 1] + xs[j]) / 2, cy = (ys[i - 1] + ys[i]) / 2, slack = 6;
    const beside = upright.filter(l => l.y0 - slack <= cy && cy <= l.y1 + slack), around = level.filter(l => l.x0 - slack <= cx && cx <= l.x1 + slack);
    const left = beside.findLast(l => l.x0 < cx), right = beside.find(l => l.x0 > cx), top = around.findLast(l => l.y0 < cy), bottom = around.find(l => l.y0 > cy);
    if (left && right && top && bottom) out.set([left.x0, right.x0, top.y0, bottom.y0].map(n => Math.round(n / 6)).join(), { x0: left.x0, x1: right.x0, y0: top.y0, y1: bottom.y0 });
  }
  // Where part of a line was missed, a box can swallow its neighbours. Their own boxes are the ones to trust.
  const all = [...out.values()], holds = (a: Omit<Box, "text">, b: Omit<Box, "text">) => { const x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2; return a.x0 < x && x < a.x1 && a.y0 < y && y < a.y1; };
  const size = (b: Omit<Box, "text">) => (b.x1 - b.x0) * (b.y1 - b.y0);
  return all.filter(a => !all.some(b => b !== a && size(b) < size(a) * 0.8 && holds(a, b)));
}

/** Text pieces in reading order, with wrapped lines joined back up. */
export function flow(pieces: Piece[]): string {
  const rows: Piece[][] = [];
  for (const p of [...pieces].sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - p.y) < Math.max(row[0].h, p.h) * 0.6) row.push(p); else rows.push([p]);
  }
  return rows.map(row => {
    let text = "", end = -Infinity;
    for (const p of row.sort((a, b) => a.x - b.x)) { text += (text && p.x - end > p.h * 0.15 ? " " : "") + p.text; end = p.x + p.w; }
    return text.trim();
  }).reduce((all, row) => all.endsWith("-") && /^[a-z]/.test(row) ? all.slice(0, -1) + row : all ? all + " " + row : row, "").replace(/\s+/g, " ");
}

type Matrix = number[];
const times = (m: Matrix, n: Matrix): Matrix => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];

/** The straight lines a PDF page draws. Thin filled bars count too: Word and Excel draw borders that way. */
export function pdfLines(list: { fnArray: number[]; argsArray: unknown[][] }, ops: Record<string, number>, view: Matrix): Line[] {
  const out: Line[] = [], stack: Matrix[] = [];
  let now = view;
  const add = (x0: number, y0: number, x1: number, y1: number) => {
    if (Math.abs(x1 - x0) <= 1.5 || Math.abs(y1 - y0) <= 1.5) out.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) });
  };
  list.fnArray.forEach((fn, i) => {
    const args = list.argsArray[i];
    if (fn === ops.save) stack.push(now);
    else if (fn === ops.restore) now = stack.pop() ?? view;
    else if (fn === ops.transform) now = times(now, args as Matrix);
    else if (fn === ops.paintFormXObjectBegin) { stack.push(now); if (args[0]) now = times(now, args[0] as Matrix); }
    else if (fn === ops.paintFormXObjectEnd) now = stack.pop() ?? view;
    else if (fn === ops.constructPath) {
      if (args[0] === ops.endPath) return;        // only marks an area, draws nothing
      const path = (args[1] as (ArrayLike<number> | null)[])[0];
      if (!path || out.length > 40_000) return;
      let first: number[] = [], at: number[] = [];
      const point = (x: number, y: number) => [now[0] * x + now[2] * y + now[4], now[1] * x + now[3] * y + now[5]];
      for (let k = 0; k < path.length;) {
        const kind = path[k++];
        if (kind === 0) { first = at = point(path[k], path[k + 1]); k += 2; }
        else if (kind === 1) { const to = point(path[k], path[k + 1]); add(at[0], at[1], to[0], to[1]); at = to; k += 2; }
        else if (kind === 2) { at = point(path[k + 4], path[k + 5]); k += 6; }
        else if (kind === 3) { at = point(path[k + 2], path[k + 3]); k += 4; }
        else if (kind === 4) { add(at[0], at[1], first[0], first[1]); at = first; }
        else break;
      }
    }
  });
  return out;
}
