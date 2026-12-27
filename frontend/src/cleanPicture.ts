/** Prepares a scan or photo for OCR: evens the light, straightens the page and rubs out table lines. */

export function cleanPicture(source: HTMLCanvasElement): HTMLCanvasElement {
  const pen = source.getContext("2d", { willReadFrequently: true })!;
  const { width, height } = source;
  const picture = pen.getImageData(0, 0, width, height);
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
  eraseLines(flat);
  p.putImageData(flat, 0, 0);
  return out;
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

/** Whitens dark runs too long to be part of a letter. */
function eraseLines({ data: d, width, height }: ImageData) {
  const long = Math.max(60, Math.round(Math.max(width, height) * 0.035));
  const dark = new Uint8Array(width * height), wipe = new Uint8Array(width * height);
  for (let i = 0; i < dark.length; i++) dark[i] = d[i * 4] < INK + 30 ? 1 : 0;
  const scan = (count: number, length: number, index: (line: number, at: number) => number, side: number) => {
    for (let line = 0; line < count; line++) {
      let from = -1, last = -9;
      for (let at = 0; at <= length; at++) {
        if (at < length && dark[index(line, at)]) { if (at - last > 3) from = at; last = at; }
        else if (from >= 0 && at - last > 3 || at === length) {
          if (from >= 0 && last - from >= long) for (let k = from; k <= last; k++) for (const s of [-side, side])
            // Outwards from the line through its soft edge, a few pixels at most.
            for (let n = 0, j = index(line, k); n <= 5 && j >= 0 && j < wipe.length && (n < 2 || d[j * 4] < 250); n++, j += s) wipe[j] = 1;
          from = -1;
        }
      }
    }
  };
  scan(height, width, (y, x) => y * width + x, width);
  scan(width, height, (x, y) => y * width + x, 1);
  for (let i = 0; i < wipe.length; i++) if (wipe[i]) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
}
