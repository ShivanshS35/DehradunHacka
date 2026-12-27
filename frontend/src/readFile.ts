/** Turns a timetable file into rows of text. Everything happens in the browser: the file is never uploaded. */
import { cleanPicture, strips } from "./cleanPicture";
import { findExams, findInBoxes, textRows, type Cell, type Found } from "./examDates";
import { codesOf, vote, type Word } from "./ocrText";
import { boxUp, cells, pdfLines, type Box, type Piece } from "./tables";

export const ACCEPT = ".pdf,.xlsx,.csv,.txt,.png,.jpg,.jpeg,.webp,.heic";
const MAX_MB = 15, MAX_PAGES = 30, MAX_SCANS = 8;
type Say = (text: string) => void;
/** `pages` holds the table boxes of each page; `rows` is everything as plain rows. */
type Result = { pages: Box[][]; rows: Cell[][]; scanned: boolean; note: string };

/** Offers pictures to the AI. Gives back its exams, or null to read them on this device instead. */
export type AskAI = (pictures: HTMLCanvasElement[]) => Promise<Found[] | null>;
type Answer = { found: Found[]; scanned: boolean; note: string };

/** Reads a timetable and finds the exams in it. Files that hold real text never leave the device;
 *  only a picture is offered to `ask`, which must get the person's agreement first. */
export async function readExams(file: File, say: Say, today: string, ask?: AskAI): Promise<Answer> {
  const look = (r: Result) => { const boxed = findInBoxes(r.pages, today, r.scanned); return boxed.some(f => f.start) ? boxed : findExams(r.rows, today, r.scanned); };
  const kind = file.name.toLowerCase().split(".").pop() ?? "", isPdf = kind === "pdf", isPicture = PICTURES.includes(kind);
  if (!isPicture) {
    const read = await readFile(file, say, isPdf ? "text" : undefined), found = look(read);
    if (!isPdf || found.some(f => f.start)) return { found, scanned: false, note: read.note };
  }
  if (ask) {
    const found = await ask(isPicture ? [await picture(file)] : await pdfPictures(file, say));
    if (found) return { found, scanned: true, note: isPdf ? `Only the first ${SENT_PAGES} pages of a scanned PDF are read this way.` : "" };
  }
  // Every page of a PDF is read as a picture here: some scanner apps hide unreadable text behind it.
  const read = await readFile(file, say, "picture");
  return { found: look(read), scanned: true, note: read.note };
}

/** Pictures for the AI: redrawn, so details a phone hides in a photo, such as where it was taken, are not passed on. */
export function toJpegs(pictures: HTMLCanvasElement[]): string[] {
  const room = 3_600_000 / pictures.length;
  return pictures.map(p => {
    for (let scale = Math.min(3, 2600 / Math.max(p.width, p.height)), quality = 0.88; ; scale *= 0.8, quality = 0.8) {
      const out = document.createElement("canvas"); out.width = Math.max(1, Math.round(p.width * scale)); out.height = Math.max(1, Math.round(p.height * scale));
      const pen = out.getContext("2d")!; pen.imageSmoothingQuality = "high"; pen.drawImage(p, 0, 0, out.width, out.height);
      const data = out.toDataURL("image/jpeg", quality).split(",")[1];
      if (data.length < room || scale < 0.15) return data;
    }
  });
}

async function picture(file: File): Promise<HTMLCanvasElement> {
  let image: ImageBitmap;
  try { image = await createImageBitmap(file); } catch { throw new Error(/\.hei[cf]$/i.test(file.name) ? "This browser can’t open iPhone HEIC photos. Take a screenshot of it, or save it as JPG, then try again." : "We couldn’t open that picture. Try a PNG or JPG."); }
  const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
  const pen = canvas.getContext("2d", { willReadFrequently: true })!; pen.fillStyle = "#fff"; pen.fillRect(0, 0, canvas.width, canvas.height); pen.drawImage(image, 0, 0);
  image.close();
  return canvas;
}

/** Rows of a sheet as boxes, so branch columns and dates written once are understood. */
const asBoxes = (rows: Cell[][]): Box[] => rows.flatMap((row, y) => row.filter(c => c.text.trim()).map(c => ({ text: c.text.trim(), x0: c.x, x1: c.x + 100, y0: y * 20, y1: y * 20 + 20 })));

const PICTURES = ["png", "jpg", "jpeg", "webp", "heic", "heif"];
async function readFile(file: File, say: Say, pages?: "text" | "picture"): Promise<Result> {
  if (file.size > MAX_MB * 1e6) throw new Error(`That file is too big. Please use one under ${MAX_MB} MB.`);
  if (!file.size) throw new Error("That file is empty.");
  const kind = file.name.toLowerCase().split(".").pop() ?? "";
  if (kind === "txt" || kind === "csv") { const rows = textRows(await plain(file)); return { pages: rows.some(r => r.length > 2) ? [asBoxes(rows)] : [], rows, scanned: false, note: "" }; }
  if (kind === "xlsx") { const sheets = await sheet(file); return { pages: sheets.map(asBoxes), rows: sheets.flat(), scanned: false, note: "" }; }
  if (kind === "pdf") return pdf(file, say, pages);
  if (PICTURES.includes(kind)) return photo(file, say);
  if (kind === "xls") throw new Error("That’s an older Excel file. Open it, save it as .xlsx, then try again.");
  throw new Error("Please choose a PDF, Excel (.xlsx), CSV, text file or photo.");
}

async function plain(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "";
  if (wide) return new TextDecoder(wide).decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}

async function sheet(file: File): Promise<Cell[][][]> {
  const { default: readSheets } = await import("read-excel-file/browser");
  let sheets;
  try { sheets = await readSheets(file); } catch { throw new Error("We couldn’t open that Excel file. Is it password-protected?"); }
  return sheets.map(s => s.data.slice(0, 2000).map(row => row.flatMap((v, i) => {
    // Excel stores dates as numbers; these arrive as midnight UTC.
    const text = v instanceof Date ? (v.getUTCFullYear() > 1950 ? v.toISOString().slice(0, 10) : "") : v == null ? "" : String(v);
    return text ? [{ text, x: i * 100 }] : [];
  })));
}

/** Pieces of text on a page to rows of cells: same height is a row, a wide gap starts a new cell. */
export function toRows(pieces: Piece[], words = false): Cell[][] {
  const lines: Piece[][] = [];
  for (const p of pieces.filter(p => p.text.trim()).sort((a, b) => a.y - b.y)) {
    const line = lines.findLast(l => Math.abs(l[0].y - p.y) < Math.max(l[0].h, p.h) * 0.6);
    if (line) line.push(p); else lines.push([p]);
  }
  return lines.map(line => {
    const cells: (Cell & { end: number })[] = [];
    for (const p of line.sort((a, b) => a.x - b.x)) {
      const last = cells.at(-1), gap = last ? p.x - last.end : Infinity;
      if (last && gap < p.h * 1.1) { last.text += (words || gap > p.h * 0.15 ? " " : "") + p.text; last.end = p.x + p.w; }
      else cells.push({ text: p.text, x: p.x, end: p.x + p.w });
    }
    return cells.map(({ text, x }) => ({ text, x }));
  });
}

const SENT_PAGES = 4;
/** The first pages of a PDF as pictures. */
async function pdfPictures(file: File, say: Say): Promise<HTMLCanvasElement[]> {
  say("Preparing the pages…");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/reader/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), wasmUrl: "/reader/", stopAtErrors: false });
  try {
    const doc = await task.promise, out: HTMLCanvasElement[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, SENT_PAGES); n++) {
      const page = await doc.getPage(n), view = page.getViewport({ scale: 1 }), big = page.getViewport({ scale: Math.min(3, 2400 / Math.max(view.width, view.height)) });
      const canvas = document.createElement("canvas"); canvas.width = big.width; canvas.height = big.height;
      await page.render({ canvas, viewport: big }).promise;
      out.push(canvas);
    }
    return out;
  } finally { await task.destroy(); }
}

async function pdf(file: File, say: Say, want?: "text" | "picture"): Promise<Result> {
  say("Opening the PDF…");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/reader/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), wasmUrl: "/reader/", stopAtErrors: false });
  let reader: Reader | undefined;
  try {
    const doc = await task.promise.catch(e => {
      throw new Error(e?.name === "PasswordException" ? "That PDF has a password. Save a copy without one, then try again." : "We couldn’t open that PDF. It may be damaged.");
    });
    const rows: Cell[][] = [], tables: Box[][] = [], pages = Math.min(doc.numPages, MAX_PAGES);
    let scans = 0, pictures = 0, skipped = doc.numPages - pages;
    for (let n = 1; n <= pages; n++) {
      const page = await doc.getPage(n), view = page.getViewport({ scale: 1 });
      const pieces = (await page.getTextContent()).items.flatMap(t => {
        if (!("str" in t) || !t.str.trim()) return [];
        const [x, y] = view.convertToViewportPoint(t.transform[4], t.transform[5]);
        // Turned text (a side heading) would land in the wrong box.
        if (Math.abs(t.transform[1]) > Math.abs(t.transform[0])) return [];
        const h = t.height || 10;
        return [{ text: t.str, x, y: y - h * 0.35, w: t.width, h }];
      });
      if (pieces.reduce((sum, p) => sum + p.text.trim().length, 0) >= 25 && want !== "picture") {
        const { boxes } = boxUp(pieces, pdfLines(await page.getOperatorList(), pdfjs.OPS, view.transform));
        tables.push(boxes); rows.push(...toRows(pieces));
        continue;
      }
      // Hardly any text means the page is a picture, so read it with OCR.
      if (want === "text") { pictures++; continue; }
      if (scans >= MAX_SCANS) { skipped++; continue; }
      scans++;
      reader ??= await startReader(say);
      say(`Reading scanned page ${n} of ${pages}…`);
      const big = page.getViewport({ scale: Math.min(3, 2400 / Math.max(view.width, view.height)) });
      const canvas = document.createElement("canvas");
      canvas.width = big.width; canvas.height = big.height;
      await page.render({ canvas, viewport: big }).promise;
      const got = await reader.read(canvas);
      rows.push(...got.rows); tables.push(got.boxes);
      canvas.width = canvas.height = 0;
    }
    return { pages: tables, rows, scanned: scans > 0, note: pictures > 0 ? `${pictures} ${pictures === 1 ? "page is a picture and was" : "pages are pictures and were"} not read. Add those as screenshots.` : skipped > 0 ? `This file is long, so ${skipped} ${skipped === 1 ? "page was" : "pages were"} not read.` : "" };
  } finally {
    await reader?.stop();
    await task.destroy();
  }
}

async function photo(file: File, say: Say): Promise<Result> {
  let image: ImageBitmap;
  try { image = await createImageBitmap(file); } catch { throw new Error(/\.hei[cf]$/i.test(file.name) ? "This browser can’t open iPhone HEIC photos. Take a screenshot of it, or save it as JPG, then try again." : "We couldn’t open that picture. Try a PNG or JPG."); }
  // OCR reads small print better when it is enlarged, and huge photos only slow it down.
  // A small screenshot has tiny letters, so it is enlarged more, up to about five million pixels.
  const scale = Math.max(0.2, Math.max(image.width, image.height) < 1300 ? Math.min(4.5, Math.sqrt(5e6 / (image.width * image.height)), 6000 / Math.max(image.width, image.height)) : Math.min(3, 2400 / Math.max(image.width, image.height)));
  const canvas = document.createElement("canvas");
  canvas.width = image.width * scale; canvas.height = image.height * scale;
  const pen = canvas.getContext("2d", { willReadFrequently: true })!;
  pen.fillStyle = "#fff"; pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.imageSmoothingQuality = "high";
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  const small = document.createElement("canvas");
  if (scale > 1) { small.width = image.width; small.height = image.height; const q = small.getContext("2d", { willReadFrequently: true })!; q.fillStyle = "#fff"; q.fillRect(0, 0, small.width, small.height); q.drawImage(image, 0, 0); }
  image.close();
  const reader = await startReader(say);
  try { say("Reading the picture…"); const { rows, boxes, tiny } = await reader.read(canvas, scale > 1 ? { canvas: small, scale } : undefined); return { pages: [boxes], rows, scanned: true, note: tiny ? "The writing in this picture is very small, so course codes may be slightly off. A bigger screenshot or the original PDF reads better." : "" }; } finally { await reader.stop(); }
}

type Reader = { read: (canvas: HTMLCanvasElement, raw?: { canvas: HTMLCanvasElement; scale: number }) => Promise<{ rows: Cell[][]; boxes: Box[]; tiny?: boolean }>; stop: () => Promise<unknown> };
async function startReader(say: Say): Promise<Reader> {
  say("Getting the text reader ready. The first time takes a little longer…");
  const { createWorker, OEM, PSM } = await import("tesseract.js");
  let worker;
  try {
    worker = await createWorker("eng", OEM.LSTM_ONLY, { workerPath: "/reader/worker.min.js", corePath: "/reader", langPath: "/reader", workerBlobURL: false });
  } catch { throw new Error("We couldn’t start the text reader. Check your connection and try again."); }
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: "1" });
  return {
    stop: () => worker.terminate(),
    async read(picture, raw) {
      const look = async (turned: HTMLCanvasElement) => {
        const { canvas, lines, turned: tilted } = cleanPicture(turned);
        const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
        const words = (data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => {
          const h = l.bbox.y1 - l.bbox.y0;
          return l.words.filter(w => w.confidence > 25).map(w => ({ text: w.text, sure: w.confidence, x: w.bbox.x0, y: (w.bbox.y0 + w.bbox.y1) / 2, line: (l.bbox.y0 + l.bbox.y1) / 2, w: w.bbox.x1 - w.bbox.x0, h }));
        })));
        return { canvas, lines, words, asGiven: !tilted && turned === picture, clear: words.filter(w => w.sure > 70 && /[a-z\d]{3}/i.test(w.text)).length };
      };
      let best = await look(picture);
      // Few clear words usually means the page is on its side or upside down.
      for (const turn of [90, 270, 180]) {
        if (best.clear >= 12) break;
        say("Turning the page to read it…");
        const next = await look(rotate(picture, turn));
        if (next.clear > best.clear) best = next;
      }
      // Bring sizes back to about one unit per screen point, as in a normal PDF.
      const k = 800 / best.canvas.width;
      const words = best.words.map(w => ({ text: fixDigits(w.text), x: w.x * k, y: w.line * k, w: w.w * k, h: w.h * k }));
      const lines = best.lines.map(l => ({ x0: l.x0 * k, y0: l.y0 * k, x1: l.x1 * k, y1: l.y1 * k }));
      const rows = toRows(words, true), boxes = boxUp(words, lines).boxes, all = cells(best.lines);
      if (all.length < 6) return { rows, boxes };
      // A real table: read it again box by box, which is far surer for small print and coloured boxes.
      say("Reading the table…");
      type Cut = (typeof all)[number];
      const readings = new Map<Cut, Word[][]>(all.map(c => [c, []]));
      const sizes: number[] = [];
      const pass = async (which: Cut[], size: { line: number; bold: number }) => {
        // Cut from the picture as it came where possible: enlarging tiny print twice blurs it.
        const from = raw && raw.scale > 1 && best.asGiven ? raw : { canvas: best.canvas, scale: 1 }, f = 1 / from.scale;
        const areas = which.map(of => ({ of, area: { x0: of.x0 * f, x1: of.x1 * f, y0: of.y0 * f, y1: of.y1 * f } }));
        for (const { canvas, parts } of strips(from.canvas, areas, size)) {
          const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
          const lines = (data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines)).map(l => ({ y: (l.bbox.y0 + l.bbox.y1) / 2, x: l.bbox.x0, words: l.words.map(w => ({ text: fixDigits(w.text), sure: w.confidence })) }));
          for (const p of parts) sizes.push(from === raw ? p.small : p.small / (raw?.scale ?? 1));
          for (const { of, y0, y1 } of parts) readings.get(of)!.push(lines.filter(l => l.y >= y0 && l.y < y1).sort((a, b) => a.y - b.y).flatMap(l => l.words));
          canvas.width = canvas.height = 0;
        }
      };
      await pass(all, { line: 36, bold: 1.6 });
      // Below about five pixels a letter is a smudge: better to say so than to list nonsense.
      const tall = sizes.sort((a, b) => a - b)[sizes.length >> 1] ?? 99;
      if (raw && tall < 5) throw new Error("The writing in this picture is too small to read. Zoom in on the timetable and take a new screenshot, or use the original PDF.");
      // Anything it wasn't sure of is read again at other sizes and weights, and the readings vote.
      const unsure = all.filter(c => readings.get(c)!.some(r => r.length && r.some(w => w.sure < 80))).slice(0, 150);
      const again = [{ line: 27, bold: 1 }, { line: 45, bold: 1 }, { line: 54, bold: 1.6 }];
      for (const [i, size] of again.entries()) if (unsure.length) { say(`Double-checking small print, ${i + 1} of ${again.length}…`); await pass(unsure, size); }
      const codes = codesOf([...readings.values()]);
      const read = all.flatMap(c => { const text = vote(readings.get(c)!, codes); return text ? [{ text, x0: c.x0 * k, x1: c.x1 * k, y0: c.y0 * k, y1: c.y1 * k }] : []; });
      // Keep anything the first reading found outside the boxes that were cut out, so a missed line can't lose a column.
      const covered = (b: Box) => read.some(r => r.x0 < (b.x0 + b.x1) / 2 && (b.x0 + b.x1) / 2 < r.x1 && r.y0 < (b.y0 + b.y1) / 2 && (b.y0 + b.y1) / 2 < r.y1 || (r.x0 + r.x1) / 2 > b.x0 && (r.x0 + r.x1) / 2 < b.x1 && (r.y0 + r.y1) / 2 > b.y0 && (r.y0 + r.y1) / 2 < b.y1);
      return { rows, boxes: read.length ? [...read, ...boxes.filter(b => !covered(b))] : boxes, tiny: !!raw && tall < 9 };
    },
  };
}

/** OCR mixes up O and 0, or l and 1. Inside something shaped like a date, only digits make sense. */
export const fixDigits = (text: string) => /^[\dOolI|SB]{1,2}([-/.])[\dOolI|SB]{1,2}\1[\dOolI|SB]{2,4}[,.)]?$/.test(text) && /\d/.test(text)
  ? text.replace(/[Oo]/g, "0").replace(/[lI|]/g, "1").replace(/S/g, "5").replace(/B/g, "8") : text;

function rotate(source: HTMLCanvasElement, turn: number): HTMLCanvasElement {
  const out = document.createElement("canvas"), side = turn !== 180;
  out.width = side ? source.height : source.width; out.height = side ? source.width : source.height;
  const pen = out.getContext("2d", { willReadFrequently: true })!;
  pen.translate(out.width / 2, out.height / 2); pen.rotate(turn * Math.PI / 180);
  pen.drawImage(source, -source.width / 2, -source.height / 2);
  return out;
}
