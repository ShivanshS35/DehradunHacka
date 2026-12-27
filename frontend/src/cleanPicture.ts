/** Prepares a scan or photo for OCR: evens the light, straightens the page and lifts out the table lines. */
import type { Line } from "./tables";

/** `lines` are the table's own lines, in the cleaned picture's pixels. */
export function cleanPicture(source: HTMLCanvasElement): { canvas: HTMLCanvasElement; lines: Line[]; turned: boolean } {
  const pen = source.getContext("2d", { willReadFrequently: true })!;
  const { width, height } = source;
  const picture = pen.getImageData(0, 0, width, height);
  darkToLight(picture);
  evenLight(picture);
  pen.putImageData(picture, 0, 0);
  const angle = tilt(picture);
  let out = source;
  if (Math.abs(angle) >= 0.1) {
    const turn = -angle * Math.PI / 180, cos = Math.abs(Math.cos(turn)), sin = Math.abs(Math.sin(turn));
    out = document.createElement("canvas");
    out.width = Math.ceil(width * cos + height * sin); out.height = Math.ceil(width * sin + height * cos);
    const p = out.getContext("2d", { willReadFrequently: true })!;
    p.fillStyle = "#fff"; p.fillRect(0, 0, out.width, out.height);
    p.translate(out.width / 2, out.height / 2); p.rotate(turn); p.drawImage(source, -width / 2, -height / 2);
    p.setTransform(1, 0, 0, 1, 0, 0);
  }
  const p = out.getContext("2d", { willReadFrequently: true })!, flat = p.getImageData(0, 0, out.width, out.height);
  const lines = liftLines(flat);
  p.putImageData(flat, 0, 0);
  return { canvas: out, lines, turned: out !== source };
}

/** Light text on a dark patch, such as a coloured heading or a dark-mode screenshot, is flipped to dark on light. */
function darkToLight({ data: d, width, height }: ImageData) {
  const block = 16, cols = Math.ceil(width / block), rows = Math.ceil(height / block);
  const mid = new Float32Array(cols * rows), high = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const seen: number[] = [];
    for (let y = r * block; y < Math.min(height, (r + 1) * block); y += 2) for (let x = c * block; x < Math.min(width, (c + 1) * block); x += 2) { const i = (y * width + x) * 4; seen.push(d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11); }
    seen.sort((a, b) => a - b);
    mid[r * cols + c] = seen[seen.length >> 1]; high[r * cols + c] = seen[Math.floor(seen.length * 0.98)];
  }
  const light = [...mid].sort((a, b) => a - b)[Math.floor(mid.length * 0.9)];
  const limit = Math.max(light, 200) * 0.5;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    // Go by the neighbourhood, so a thick black letter isn't taken for a dark patch.
    let dark = 0, all = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -2; dc <= 2; dc++) if (r + dr >= 0 && r + dr < rows && c + dc >= 0 && c + dc < cols) { all++; if (mid[(r + dr) * cols + c + dc] < limit) dark++; }
    if (mid[r * cols + c] >= limit && !(high[r * cols + c] > limit && dark / all > 0.6) || dark / all < 0.45) continue;
    for (let y = r * block; y < Math.min(height, (r + 1) * block); y++) for (let x = c * block; x < Math.min(width, (c + 1) * block); x++) { const i = (y * width + x) * 4; d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; }
  }
}

/** Dark text on white, whatever the shadows: each spot is compared with the paper around it. */
function evenLight({ data: d, width, height }: ImageData) {
  const block = 24, cols = Math.ceil(width / block), rows = Math.ceil(height / block);
  const grey = new Uint8ClampedArray(width * height), paper = new Float32Array(cols * rows);
  for (let i = 0; i < grey.length; i++) grey[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    // Near the block's brightest, ignoring stray specks.
    const seen: number[] = [];
    for (let y = r * block; y < Math.min(height, (r + 1) * block); y += 3) for (let x = c * block; x < Math.min(width, (c + 1) * block); x += 3) seen.push(grey[y * width + x]);
    paper[r * cols + c] = seen.sort((a, b) => a - b)[Math.floor(seen.length * 0.85)];
  }
  const at = (r: number, c: number) => paper[Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, c))];
  for (let y = 0; y < height; y++) {
    const ry = y / block - 0.5, r = Math.floor(ry), fy = ry - r;
    for (let x = 0; x < width; x++) {
      const rx = x / block - 0.5, c = Math.floor(rx), fx = rx - c, i = y * width + x;
      const light = (at(r, c) * (1 - fx) + at(r, c + 1) * fx) * (1 - fy) + (at(r + 1, c) * (1 - fx) + at(r + 1, c + 1) * fx) * fy;
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.min(255, grey[i] / Math.max(light, 1) * 262);
      d[i * 4 + 3] = 255;
    }
  }
}

const INK = 175;

/** Degrees the page leans: at the right angle, lines of text pile up into the sharpest rows. */
function tilt({ data: d, width, height }: ImageData): number {
  const xs: number[] = [], ys: number[] = [];
  const step = Math.max(1, Math.round(Math.sqrt(width * height / 600_000)));
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) if (d[(y * width + x) * 4] < INK) { xs.push(x); ys.push(y); }
  if (xs.length < 200) return 0;
  const score = (deg: number) => {
    const s = Math.sin(deg * Math.PI / 180), c = Math.cos(deg * Math.PI / 180), bins = new Float64Array(Math.ceil((width + height) / 2) + 2), off = width * Math.abs(s);
    for (let i = 0; i < xs.length; i++) bins[Math.max(0, Math.floor((ys[i] * c - xs[i] * s + off) / 2))]++;
    return bins.reduce((sum, n) => sum + n * n, 0);
  };
  const best = (from: number, to: number, by: number) => {
    let top = 0, high = -1;
    for (let a = from; a <= to + 1e-9; a += by) { const n = score(a); if (n > high) { high = n; top = a; } }
    return top;
  };
  const rough = best(-8, 8, 0.5);
  return best(rough - 0.5, rough + 0.5, 0.1);
}

type Run = { at: number; from: number; to: number };
type Stroke = { first: number; last: number; from: number; to: number; runs: Run[] };

/** Finds the table's lines, whitens them, and returns them. In small bold print letters blur into long dark runs too,
 *  so a run only counts when it has clear space on both sides, or reaches lines going the other way at both ends. */
function liftLines({ data: d, width, height }: ImageData): Line[] {
  const long = Math.min(120, Math.max(60, Math.round(Math.max(width, height) * 0.035)));
  const dark = new Uint8Array(width * height), wipe = new Uint8Array(width * height);
  for (let i = 0; i < dark.length; i++) dark[i] = d[i * 4] < INK + 30 ? 1 : 0;

  const strokes = (count: number, length: number, index: (line: number, at: number) => number): Stroke[] => {
    const out: Stroke[] = [];
    let recent: Stroke[] = [];
    for (let line = 0; line < count; line++) {
      let from = -1, last = -9;
      const close = () => {
        if (from >= 0 && last - from >= long) {
          // A drawn line is a few pixels thick: rows of pixels that touch are one line.
          const old = recent.findLast(s => line - s.last <= 4 && from <= s.to && last >= s.from), run = { at: line, from, to: last };
          if (old) { old.last = line; old.from = Math.min(old.from, from); old.to = Math.max(old.to, last); old.runs.push(run); }
          else { const s = { first: line, last: line, from, to: last, runs: [run] }; out.push(s); recent.push(s); }
        }
        from = -1;
      };
      for (let at = 0; at < length; at++) if (dark[index(line, at)]) { if (at - last > 3) { close(); from = at; } last = at; }
      close();
      if (line % 16 === 0) recent = recent.filter(s => line - s.last <= 4);
    }
    return out;
  };
  const across = (y: number, x: number) => y * width + x, along = (x: number, y: number) => y * width + x;
  const clear = (s: Stroke, count: number, index: (line: number, at: number) => number) => [-1, 1].every(side => {
    let ink = 0, all = 0;
    // Start past the line's own soft edge, which is wider on an enlarged picture.
    const start = 4 + Math.ceil((s.last - s.first + 1) * 0.6);
    for (let off = start; off <= start + 8; off += 2) {
      const line = side < 0 ? s.first - off : s.last + off;
      if (line < 0 || line >= count) continue;
      for (let at = s.from; at <= s.to; at += 2) { all++; ink += dark[index(line, at)]; }
    }
    return ink <= all * 0.16;
  });
  const thin = (s: Stroke) => s.last - s.first <= 24;
  const level = strokes(height, width, across).filter(thin), upright = strokes(width, height, along).filter(thin);
  const meets = (s: Stroke, others: Stroke[]) => [s.from, s.to].every(end => others.some(o => Math.abs((o.first + o.last) / 2 - end) <= 12 && o.from - 12 <= s.last && o.to + 12 >= s.first));
  const sureUp = upright.filter(s => clear(s, width, along)), sureLevel = level.filter(s => clear(s, height, across));
  const rows = level.filter(s => sureLevel.includes(s) || meets(s, sureUp)), cols = upright.filter(s => sureUp.includes(s) || meets(s, sureLevel));

  const rub = (list: Stroke[], index: (line: number, at: number) => number, side: number) => {
    // Outwards from the line through its soft edge, a few pixels at most.
    for (const { runs } of list) for (const r of runs) for (let k = r.from; k <= r.to; k++) for (const s of [-side, side])
      for (let n = 0, j = index(r.at, k); n <= 5 && j >= 0 && j < wipe.length && (n < 2 || d[j * 4] < 250); n++, j += s) wipe[j] = 1;
  };
  rub(rows, across, width); rub(cols, along, 1);
  for (let i = 0; i < wipe.length; i++) if (wipe[i]) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
  const mid = (s: Stroke) => (s.first + s.last) / 2;
  return [...rows.map(s => ({ x0: s.from, x1: s.to, y0: mid(s), y1: mid(s) })), ...cols.map(s => ({ x0: mid(s), x1: mid(s), y0: s.from, y1: s.to }))];
}

type Area = { x0: number; y0: number; x1: number; y1: number };
/** `small` is how tall one line of writing was in the picture as given, in pixels. */
export type Strip<T> = { canvas: HTMLCanvasElement; parts: { of: T; y0: number; y1: number; small: number }[] };
type Grey = { data: Float32Array; w: number; h: number };

/** Enlarges or shrinks with a Lanczos filter: much crisper on tiny print than a browser's own scaling. */
function resize({ data, w, h }: Grey, scale: number): Grey {
  const kernel = (x: number) => x === 0 ? 1 : Math.abs(x) >= 3 ? 0 : 3 * Math.sin(Math.PI * x) * Math.sin(Math.PI * x / 3) / (Math.PI * Math.PI * x * x);
  const plan = (from: number, to: number) => Array.from({ length: to }, (_, i) => {
    const at = (i + 0.5) * from / to - 0.5, wide = Math.max(1, from / to), first = Math.ceil(at - 3 * wide), take: [number, number][] = [];
    let sum = 0;
    for (let k = first; k <= at + 3 * wide; k++) { const v = kernel((k - at) / wide); sum += v; take.push([Math.min(from - 1, Math.max(0, k)), v]); }
    return take.map(([k, v]) => [k, v / sum] as const);
  });
  const W = Math.max(1, Math.round(w * scale)), H = Math.max(1, Math.round(h * scale)), across = plan(w, W), down = plan(h, H);
  const mid = new Float32Array(W * h), out = new Float32Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) { let v = 0; for (const [k, f] of across[x]) v += data[y * w + k] * f; mid[y * W + x] = v; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (const [k, f] of down[y]) v += mid[k * W + x] * f; out[y * W + x] = Math.min(255, Math.max(0, v)); }
  return { data: out, w: W, h: H };
}

/** Cuts the text out of each box and lays the pieces one below another at a comfortable size, so OCR can't mix up columns.
 *  `line` is the height to give a line of writing; `bold` above 1 darkens faint print. */
export function strips<T>(source: HTMLCanvasElement, boxes: { of: T; area: Area }[], look: { line: number; bold: number }): Strip<T>[] {
  const pen = source.getContext("2d", { willReadFrequently: true })!, GAP = 44, TALL = 5000, EDGE = 24;
  const inset = source.width < 700 ? 2 : 4;
  const cuts = boxes.flatMap(({ of, area }) => {
    const x = Math.max(0, Math.ceil(area.x0 + inset)), y = Math.max(0, Math.ceil(area.y0 + inset)), w = Math.min(source.width, Math.floor(area.x1 - inset + 1)) - x, h = Math.min(source.height, Math.floor(area.y1 - inset + 1)) - y;
    if (w < 8 || h < 6) return [];
    const { data } = pen.getImageData(x, y, w, h), grey = new Float32Array(w * h);
    for (let i = 0; i < grey.length; i++) grey[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
    // The box's own colour becomes white. A dark box with light writing is flipped first.
    let sorted = Float32Array.from(grey).sort();
    if (sorted[sorted.length >> 1] < 95) { for (let i = 0; i < grey.length; i++) grey[i] = 255 - grey[i]; sorted = Float32Array.from(grey).sort(); }
    const paper = Math.max(40, sorted[Math.floor(sorted.length * 0.85)]);
    const rows = new Uint32Array(h), cols = new Uint32Array(w);
    for (let i = 0; i < grey.length; i++) { grey[i] = Math.min(255, grey[i] / paper * 255); if (grey[i] < 150) { rows[Math.floor(i / w)]++; cols[i % w]++; } }
    const top = rows.findIndex(n => n > 0), left = cols.findIndex(n => n > 0);
    if (top < 0) return [];
    const bottom = rows.findLastIndex(n => n > 0), right = cols.findLastIndex(n => n > 0);
    // Height of one line of writing: the middle of the runs of inked rows.
    const runs: number[] = [];
    for (let r = top, from = -1; r <= bottom + 1; r++) { if (r <= bottom && rows[r]) { if (from < 0) from = r; } else if (from >= 0) { runs.push(r - from); from = -1; } }
    const lines = runs.filter(n => n >= 4).sort((a, b) => a - b), line = lines[lines.length >> 1];
    if (!line || right - left < 4) return [];
    const x0 = Math.max(0, left - 2), y0 = Math.max(0, top - 2), cw = Math.min(w, right + 3) - x0, ch = Math.min(h, bottom + 3) - y0, cut = new Float32Array(cw * ch);
    for (let r = 0; r < ch; r++) cut.set(grey.subarray((y0 + r) * w + x0, (y0 + r) * w + x0 + cw), r * cw);
    return [{ of, small: line, ...resize({ data: cut, w: cw, h: ch }, Math.min(8, Math.max(0.4, line > 90 ? 1 : look.line / line))) }];
  });
  const out: Strip<T>[] = [];
  for (let i = 0; i < cuts.length;) {
    let tall = EDGE, wide = 0, j = i;
    while (j < cuts.length && (j === i || tall + cuts[j].h < TALL)) { tall += cuts[j].h + GAP; wide = Math.max(wide, cuts[j].w); j++; }
    const canvas = document.createElement("canvas"); canvas.width = wide + EDGE * 2; canvas.height = tall;
    const p = canvas.getContext("2d")!; p.fillStyle = "#fff"; p.fillRect(0, 0, canvas.width, canvas.height);
    const parts: Strip<T>["parts"] = []; let y = EDGE;
    for (const c of cuts.slice(i, j)) {
      const piece = p.createImageData(c.w, c.h);
      for (let k = 0; k < c.data.length; k++) { const v = 255 * (c.data[k] / 255) ** look.bold; piece.data[k * 4] = piece.data[k * 4 + 1] = piece.data[k * 4 + 2] = v; piece.data[k * 4 + 3] = 255; }
      p.putImageData(piece, EDGE, y); parts.push({ of: c.of, y0: y - GAP / 2, y1: y + c.h + GAP / 2, small: c.small }); y += c.h + GAP;
    }
    out.push({ canvas, parts }); i = j;
  }
  return out;
}
