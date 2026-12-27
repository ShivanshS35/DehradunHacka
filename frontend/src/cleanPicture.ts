/** Prepares a scan or photo for OCR: evens the light, straightens the page and lifts out the table lines. */
import type { Line } from "./tables";

/** `lines` are the table's own lines, in the cleaned picture's pixels. */
export function cleanPicture(source: HTMLCanvasElement): { canvas: HTMLCanvasElement; lines: Line[] } {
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
  return { canvas: out, lines };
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

/** Whitens dark runs too long to be part of a letter, and returns them as lines. */
function liftLines({ data: d, width, height }: ImageData): Line[] {
  const lines: Line[] = [];
  const long = Math.max(60, Math.round(Math.max(width, height) * 0.035));
  const dark = new Uint8Array(width * height), wipe = new Uint8Array(width * height);
  for (let i = 0; i < dark.length; i++) dark[i] = d[i * 4] < INK + 30 ? 1 : 0;
  const scan = (count: number, length: number, index: (line: number, at: number) => number, side: number, level: boolean) => {
    const near: Line[] = [];
    for (let line = 0; line < count; line++) {
      let from = -1, last = -9;
      for (let at = 0; at <= length; at++) {
        if (at < length && dark[index(line, at)]) { if (at - last > 3) from = at; last = at; }
        else if (from >= 0 && at - last > 3 || at === length) {
          if (from >= 0 && last - from >= long) {
            // A drawn line is a few pixels thick: rows of pixels that touch are one line.
            const old = near.findLast(l => level ? line - l.y1 <= 4 && from <= l.x1 && last >= l.x0 : line - l.x1 <= 4 && from <= l.y1 && last >= l.y0);
            if (old && level) { old.y1 = line; old.x0 = Math.min(old.x0, from); old.x1 = Math.max(old.x1, last); }
            else if (old) { old.x1 = line; old.y0 = Math.min(old.y0, from); old.y1 = Math.max(old.y1, last); }
            else near.push(level ? { x0: from, x1: last, y0: line, y1: line } : { x0: line, x1: line, y0: from, y1: last });
          }
          if (from >= 0 && last - from >= long) for (let k = from; k <= last; k++) for (const s of [-side, side])
            // Outwards from the line through its soft edge, a few pixels at most.
            for (let n = 0, j = index(line, k); n <= 5 && j >= 0 && j < wipe.length && (n < 2 || d[j * 4] < 250); n++, j += s) wipe[j] = 1;
          from = -1;
        }
      }
    }
    for (const l of near) lines.push(level ? { ...l, y0: (l.y0 + l.y1) / 2, y1: (l.y0 + l.y1) / 2 } : { ...l, x0: (l.x0 + l.x1) / 2, x1: (l.x0 + l.x1) / 2 });
  };
  scan(height, width, (y, x) => y * width + x, width, true);
  scan(width, height, (x, y) => y * width + x, 1, false);
  for (let i = 0; i < wipe.length; i++) if (wipe[i]) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
  return lines;
}
