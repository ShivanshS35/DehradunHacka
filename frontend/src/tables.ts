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
