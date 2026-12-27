/** Turns a timetable file into rows of text. Everything happens in the browser: the file is never uploaded. */
import { cleanPicture } from "./cleanPicture";
import { textRows, type Cell } from "./examDates";

export const ACCEPT = ".pdf,.xlsx,.csv,.txt,.png,.jpg,.jpeg,.webp";
const MAX_MB = 15, MAX_PAGES = 30, MAX_SCANS = 8;
type Say = (text: string) => void;
type Result = { rows: Cell[][]; scanned: boolean; note: string };

export async function readFile(file: File, say: Say): Promise<Result> {
  if (file.size > MAX_MB * 1e6) throw new Error(`That file is too big. Please use one under ${MAX_MB} MB.`);
  if (!file.size) throw new Error("That file is empty.");
  const kind = file.name.toLowerCase().split(".").pop() ?? "";
  if (kind === "txt" || kind === "csv") return { rows: textRows(await plain(file)), scanned: false, note: "" };
  if (kind === "xlsx") return { rows: await sheet(file), scanned: false, note: "" };
  if (kind === "pdf") return pdf(file, say);
  if (["png", "jpg", "jpeg", "webp"].includes(kind)) return photo(file, say);
  if (kind === "xls") throw new Error("That’s an older Excel file. Open it, save it as .xlsx, then try again.");
  throw new Error("Please choose a PDF, Excel (.xlsx), CSV, text file or photo.");
}

async function plain(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "";
  if (wide) return new TextDecoder(wide).decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}

async function sheet(file: File): Promise<Cell[][]> {
  const { default: readSheets } = await import("read-excel-file/browser");
  let sheets;
  try { sheets = await readSheets(file); } catch { throw new Error("We couldn’t open that Excel file. Is it password-protected?"); }
  return sheets.flatMap(s => s.data.slice(0, 2000).map(row => row.flatMap((v, i) => {
    // Excel stores dates as numbers; these arrive as midnight UTC.
    const text = v instanceof Date ? (v.getUTCFullYear() > 1950 ? v.toISOString().slice(0, 10) : "") : v == null ? "" : String(v);
    return text ? [{ text, x: i * 100 }] : [];
  })));
}

type Piece = { text: string; x: number; y: number; w: number; h: number };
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

async function pdf(file: File, say: Say): Promise<Result> {
  say("Opening the PDF…");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/reader/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), wasmUrl: "/reader/", stopAtErrors: false });
  let reader: Reader | undefined;
  try {
    const doc = await task.promise.catch(e => {
      throw new Error(e?.name === "PasswordException" ? "That PDF has a password. Save a copy without one, then try again." : "We couldn’t open that PDF. It may be damaged.");
    });
    const rows: Cell[][] = [], pages = Math.min(doc.numPages, MAX_PAGES);
    let scans = 0, skipped = doc.numPages - pages;
    for (let n = 1; n <= pages; n++) {
      const page = await doc.getPage(n), view = page.getViewport({ scale: 1 });
      const pieces = (await page.getTextContent()).items.flatMap(t => {
        if (!("str" in t) || !t.str.trim()) return [];
        const [x, y] = view.convertToViewportPoint(t.transform[4], t.transform[5]);
        return [{ text: t.str, x, y, w: t.width, h: t.height || 10 }];
      });
      if (pieces.reduce((sum, p) => sum + p.text.trim().length, 0) >= 25) { rows.push(...toRows(pieces)); continue; }
      // Hardly any text means the page is a picture, so read it with OCR.
      if (scans >= MAX_SCANS) { skipped++; continue; }
      scans++;
      reader ??= await startReader(say);
      say(`Reading scanned page ${n} of ${pages}…`);
      const big = page.getViewport({ scale: Math.min(3, 2400 / Math.max(view.width, view.height)) });
      const canvas = document.createElement("canvas");
      canvas.width = big.width; canvas.height = big.height;
      await page.render({ canvas, viewport: big }).promise;
      rows.push(...await reader.read(canvas));
      canvas.width = canvas.height = 0;
    }
    return { rows, scanned: scans > 0, note: skipped > 0 ? `This file is long, so ${skipped} ${skipped === 1 ? "page was" : "pages were"} not read.` : "" };
  } finally {
    await reader?.stop();
    await task.destroy();
  }
}

async function photo(file: File, say: Say): Promise<Result> {
  let image: ImageBitmap;
  try { image = await createImageBitmap(file); } catch { throw new Error("We couldn’t open that picture. Try a PNG or JPG."); }
  // OCR reads small print better when it is enlarged, and huge photos only slow it down.
  const scale = Math.min(3, Math.max(0.2, 2400 / Math.max(image.width, image.height)));
  const canvas = document.createElement("canvas");
  canvas.width = image.width * scale; canvas.height = image.height * scale;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#fff"; pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const reader = await startReader(say);
  try { say("Reading the picture…"); return { rows: await reader.read(canvas), scanned: true, note: "" }; } finally { await reader.stop(); }
}

type Reader = { read: (canvas: HTMLCanvasElement) => Promise<Cell[][]>; stop: () => Promise<unknown> };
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
    async read(picture) {
      const canvas = cleanPicture(picture);
      const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
      const words = (data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => {
        const h = l.bbox.y1 - l.bbox.y0;
        return l.words.filter(w => w.confidence > 25).map(w => ({ text: w.text, x: w.bbox.x0, y: (l.bbox.y0 + l.bbox.y1) / 2, w: w.bbox.x1 - w.bbox.x0, h }));
      })));
      // Bring sizes back to about one unit per screen point, as in a normal PDF.
      const k = 800 / canvas.width;
      return toRows(words.map(w => ({ ...w, x: w.x * k, y: w.y * k, w: w.w * k, h: w.h * k })), true);
    },
  };
}
