/** Finds exams in the rows of a timetable. Knows nothing about files or the page, so it is easy to test. */

/** One piece of text and how far across the row it sits. */
export type Cell = { text: string; x: number };
import type { Box } from "./tables";
/** `group` says whose exam it is, such as "B.Tech CSE · Sem 3", when the timetable covers several courses. */
export type Found = { title: string; start: string; end: string; note: string; group?: string };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b\\.?";
const DAY = "(\\d{1,2})(?:\\s?(?:st|nd|rd|th))?";
const YEAR = "(?:[\\s,'’\\-/.]*(20\\d{2}(?!\\d)|\\d{2}(?![\\d:]|\\s*(?::|am\\b|pm\\b|a\\.m|p\\.m))))?";
const TO = "\\s*(?:-|–|—|to|till|until|&|and)\\s*";
const PATTERNS: [RegExp, (m: RegExpMatchArray) => Part[]][] = [
  // 14-16 March 2027
  [new RegExp(`\\b${DAY}${TO}${DAY}[\\s\\-/.]*(?:of\\s+)?${MONTH}${YEAR}`, "gi"), m => [part(m[1], m[3], m[4]), part(m[2], m[3], m[4])]],
  // March 14-16, 2027
  [new RegExp(`\\b${MONTH}\\s*${DAY}${TO}${DAY}(?!\\d|[:.]\\d)${YEAR}`, "gi"), m => [part(m[2], m[1], m[4]), part(m[3], m[1], m[4])]],
  [/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/g, m => [{ d: +m[3], m: +m[2], y: +m[1], fixed: true }]],
  [/\b(\d{1,2})\s?[-/.]\s?(\d{1,2})\s?[-/.]\s?((?:20)?\d{2})\b/g, m => [{ d: +m[1], m: +m[2], y: year(m[3]) }]],
  [new RegExp(`\\b${DAY}[\\s\\-/.,]*(?:of\\s+)?${MONTH}${YEAR}`, "gi"), m => [part(m[1], m[2], m[3])]],
  [new RegExp(`\\b${MONTH}[\\s\\-/.]*${DAY}(?!\\d|[:.]\\d|\\s*(?:am|pm)\\b)${YEAR}`, "gi"), m => [part(m[2], m[1], m[3])]],
];
type Part = { d: number; m: number; y?: number; fixed?: boolean };
type Hit = { from: number; to: number; parts: Part[] };

const year = (text?: string) => text ? (text.length === 2 ? 2000 + +text : +text) : undefined;
const part = (d: string, m: string, y?: string): Part => ({ d: +d, m: MONTHS.indexOf(m.slice(0, 3).toLowerCase()) + 1, y: year(y), fixed: true });

// Lines whose date is about something other than an exam.
const OTHER = /date\s+of\s+(?:birth|issue|publication|declaration)|\bd\.?o\.?b\b|\bdated?\s*[:\-]\s*\d|issued?\s+on|printed|generated|notification|circular|last\s+date|(?:form|fee)s?\b.{0,30}(?:submi|payment|deposit)|commenc|w\.?e\.?f|holiday|result|revised\s+on|admit\s+card|page\s+\d+\s+of/i;
const HEAD: Record<string, RegExp> = {
  title: /(?:subject|course|paper)\s*(?:title|name)|\b(?:subject|paper|course|exam(?:ination)?|title|module)s?\b(?!.*\b(?:code|date|day|time|no)\b)/i,
  code: /code\b|(?:subject|paper|course)\s*(?:no|id)/i,
  date: /\bdates?\b/i,
};
const NOISE = [
  /\b\d{1,2}\s*[:.]\s*\d{2}\s*(?:hrs?|hours?|a\.?m\.?|p\.?m\.?)?(?:\s*(?:-|–|—|to)\s*\d{1,2}\s*[:.]\s*\d{2}\s*(?:hrs?|hours?|a\.?m\.?|p\.?m\.?)?)?/gi,
  /\b\d{1,2}\s*(?:a\.?m\b\.?|p\.?m\b\.?)(?:\s*(?:-|–|—|to)\s*\d{1,2}\s*(?:a\.?m\b\.?|p\.?m\b\.?))?/gi,
  /\b(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?\b\.?/gi,
  /\b(?:forenoon|afternoon|morning|evening|noon|fn|an)\b(?:\s+(?:session|shift))?/gi,
  /\b(?:date|time|day|venue|room|hall)\s*[:\-]/gi,
];

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const real = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

function dates(text: string): Hit[] {
  const hits: Hit[] = [];
  for (const [pattern, read] of PATTERNS)
    for (const m of text.matchAll(pattern)) {
      const from = m.index!, to = from + m[0].length, parts = read(m);
      if (hits.some(h => from < h.to && h.from < to) || parts.some(p => p.d < 1 || p.d > 31 || p.m < 1 || (p.fixed ? p.m > 12 : p.m > 31))) continue;
      hits.push({ from, to, parts });
    }
  return hits.sort((a, b) => a.from - b.from);
}

function tidy(text: string): string {
  for (const n of NOISE) text = text.replace(n, " ");
  return text.replace(/[|_•▪*]+/g, " ").replace(/\(\s*\)|\[\s*\]/g, " ").replace(/\s+/g, " ")
    .replace(/^(?:\(?\d{1,3}\s*[.):]|\d{1,3}\s+(?=[A-Za-z]))\s*/, "").replace(/^(?:[\s,;:.\-–—/&]|(?:to|till|until|from|on|and)\s)+|(?:[\s,;:\-–—/&(]|\s(?:to|till|until|from|on|and)$)+$/gi, "").trim();
}
const letters = (t: string) => (t.match(/\p{L}/gu) ?? []).length;
const isCode = (t: string) => /^\d{0,2}[A-Z]{1,5}[\s-]?\d{2,5}[A-Z]{0,4}$/i.test(t);
const good = (t: string) => letters(t) >= 3 || (letters(t) >= 2 && t.length <= 4) || isCode(t);
const isHeading = (t: string) => /\b(?:time\s?-?table|date\s?-?sheet|schedule|semester|university|institute|college|department|board\s+of|instructions?|roll\s*n|name\s*:|note\s*:|examinations?\s*,?\s*(?:20\d\d|\w+\s+20\d\d)|academic\s+year|programme|reporting|candidate)\b/i.test(t);

type When = { start: string; end: string; guessed: boolean };

/** Works out the file's date habits (day or month first, which year), then turns a date found in it into real days. */
function calendar(whole: string[], today: string): (hit: Hit) => When | null {
  // 03/14/2027 anywhere means this file writes the month first.
  const plain = whole.filter(t => !OTHER.test(t)).flatMap(t => dates(t).flatMap(h => h.parts)).filter(p => !p.fixed);
  const monthFirst = plain.some(p => p.m > 12) && !plain.some(p => p.d > 12);
  const now = +today.slice(0, 4);
  // Years written in the file's own dates, most common first: a date missing its year belongs with them.
  const tally = new Map<number, number>();
  for (const p of whole.filter(t => !OTHER.test(t)).flatMap(t => dates(t).flatMap(h => h.parts))) if (p.y && p.y >= now - 1 && p.y <= now + 2) tally.set(p.y, (tally.get(p.y) ?? 0) + 1);
  const usual = [...tally].sort((a, b) => b[1] - a[1])[0];
  const years = whole.filter(t => !OTHER.test(t)).flatMap(t => [...t.matchAll(/\b20\d{2}\b/g)].map(m => +m[0])).filter(y => y >= now - 1 && y <= now + 2);
  const onlyYear = usual && usual[1] >= 2 ? usual[0] : new Set(years).size === 1 ? years[0] : undefined;

  return hit => {
    let guessed = false;
    const out = hit.parts.map(p => {
      let { d, m, y } = p;
      if (!p.fixed && monthFirst) [d, m] = [m, d];
      if (y === undefined) {
        guessed = onlyYear === undefined;
        y = onlyYear ?? (iso(now, m, d) >= today ? now : now + 1);
      }
      return m <= 12 && real(y, m, d) && y >= now - 1 && y <= now + 3 ? iso(y, m, d) : null;
    });
    if (out.some(x => !x)) return null;
    const start = out[0]!, end = out[out.length - 1]!;
    return end >= start && (Date.parse(end) - Date.parse(start)) / 864e5 <= 60 ? { start, end, guessed } : null;
  };
}

/** `today` as yyyy-mm-dd. Rows come straight from the file, top to bottom.
 *  In a scan, a missing date may be one the OCR couldn’t read, so it is left empty and never borrowed from the row above. */
export function findExams(rows: Cell[][], today: string, scanned = false): Found[] {
  rows = rows.map(r => r.map(c => ({ ...c, text: c.text.replace(/\s+/g, " ").trim() })).filter(c => c.text)).filter(r => r.length);
  const whole = rows.map(r => r.map(c => c.text).join(" "));
  const settle = calendar(whole, today);

  const found: Found[] = [];
  const add = (title: string, when: { start: string; end: string; guessed: boolean }) => {
    title = tidy(title).slice(0, 120);
    if (!good(title) || found.some(f => f.title.toLowerCase() === title.toLowerCase() && f.start === when.start)) return false;
    found.push({ title, start: when.start, end: when.end, note: when.guessed ? "The year wasn’t given, so please check it" : "" });
    return true;
  };

  const unread = (title: string) => {
    title = tidy(title).slice(0, 120);
    if (letters(title) >= 5 && !found.some(f => f.title.toLowerCase() === title.toLowerCase())) found.push({ title, start: "", end: "", note: "We couldn’t read this date. Type it in, then tick it" });
  };

  let head: Partial<Record<"title" | "code" | "date", number>> | undefined;
  let grid: { x: number; when: NonNullable<ReturnType<typeof settle>> }[] | undefined;
  let last: ReturnType<typeof settle> = null;
  const used = new Set<number>();
  const near = (row: Cell[], x: number) => {
    const c = row.reduce((a, b) => Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a);
    return Math.abs(c.x - x) <= 60 ? c : undefined;
  };

  rows.forEach((row, i) => {
    const text = whole[i];
    const cells = row.map(c => ({ ...c, hits: dates(c.text) }));
    const dated = cells.filter(c => c.hits.length);

    if (!dated.length) {
      const t = row.find(c => HEAD.title.test(c.text)), d = row.find(c => HEAD.date.test(c.text));
      if (row.length > 1 && (t || row.some(c => HEAD.code.test(c.text))) && d) {
        head = { title: t?.x, code: row.find(c => HEAD.code.test(c.text))?.x, date: d.x };
        grid = undefined; last = null; used.add(i);
        return;
      }
      if (grid) {
        // Subjects sit under the dates written across the top.
        for (const g of grid) {
          const c = near(row, g.x);
          if (c && !isHeading(c.text)) add(c.text, g.when);
        }
        used.add(i);
      } else if (head?.title !== undefined && (last || scanned) && row.length > 1 && !OTHER.test(text) && !isHeading(text)) {
        // A date cell that covers several rows is only written once.
        const c = near(row, head.title);
        if (c && scanned) unread(c.text); else if (c && last && add(c.text, last)) used.add(i);
      }
      return;
    }
    if (OTHER.test(text) && !(head && row.length > 2)) return;

    if (dated.length >= 3 && dated.every(c => !good(tidy(cut(c.text, c.hits))))) {
      grid = dated.flatMap(c => { const when = settle(c.hits[0]); return when ? [{ x: c.x, when }] : []; });
      head = undefined; used.add(i);
      return;
    }
    grid = undefined;

    const inDateColumn = head?.date !== undefined ? near(row, head.date) : undefined;
    const from = cells.find(c => c.hits.length && c.x === inDateColumn?.x) ?? dated[0];
    let when = settle(from.hits[0]);
    if (!when) {
      const c = scanned && head?.title !== undefined ? near(row, head.title) : undefined;
      if (c) unread(c.text);
      return;
    }
    // "14/03/2027 to 16/03/2027", in one cell or two
    const joined = whole[i], all = dates(joined);
    if (all.length >= 2 && new RegExp(`^${TO}$`, "i").test(joined.slice(all[0].to, all[1].from))) {
      const b = settle(all[1]);
      if (b && b.end >= when.start && (Date.parse(b.end) - Date.parse(when.start)) / 864e5 <= 60) when = { ...when, end: b.end };
    }
    last = when;

    let title = "";
    for (const x of [head?.title, head?.code])
      if (!title && x !== undefined) {
        const c = near(row, x);
        if (c && good(tidy(cut(c.text, dates(c.text))))) title = cut(c.text, dates(c.text));
      }
    if (!title) {
      const options = cells.map(c => tidy(cut(c.text, c.hits))).filter(t => good(t) && !/^(?:to|till|and)$/i.test(t));
      title = options.filter(t => !isCode(t)).sort((a, b) => letters(b) - letters(a))[0] ?? options[0] ?? "";
    }
    if (title && isHeading(title)) return;
    if (title) { add(title, when); used.add(i); return; }
    // The subject may be on its own line, just below the date or just above it.
    for (const j of [i + 1, i - 1]) {
      const t = whole[j] && !used.has(j) && !dates(whole[j]).length && !OTHER.test(whole[j]) ? tidy(whole[j]) : "";
      if (t && good(t) && !isHeading(t) && t.length <= 80) { add(t, when); used.add(j); break; }
    }
  });
  return found.sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : 0).slice(0, 3000);
}

const COURSE = /\b\d{0,2}[A-Z]{2,5}[\s-]?\d{3,4}[A-Z]{0,4}\b/g;
/** A box may hold several papers, each starting with its course code. */
function papers(text: string): string[] {
  const at = [...text.matchAll(COURSE)].map(m => m.index!);
  if (at.length < 2) return [text];
  // "Algebra (MA101) Physics (PH102)": codes in brackets follow the name instead.
  if (/\([^)]*$/.test(text.slice(0, at[0]))) return text.split(/(?<=\))\s*[,/&+]?\s*/).filter(Boolean);
  const lead = text.slice(0, at[0]).trim();
  return [...(good(lead) ? [lead] : []), ...at.map((from, i) => text.slice(from, at[i + 1]))];
}
const NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEK = [/\bsun(?:day)?\b/i, /\bmon(?:day)?\b/i, /\btue(?:s(?:day)?)?\b/i, /\bwed(?:nesday)?\b/i, /\bthu(?:rs(?:day)?)?\b/i, /\bfri(?:day)?\b/i, /\bsat(?:urday)?\b/i];
const SKIP = /^(?:holiday|break|lunch|gap|no\s*(?:exam|paper)s?|preparation.*|nil|na|n\/a|-+|x+|sunday|gazetted.*)$/i;
const SIDE = /\b(?:time|session|shift|slot|day|s\.?\s?no|sr\.?\s?no|sl\.?\s?no|room|hall|venue|sem(?:ester)?|program(?:me)?|branch|year|class|section|dept|department|school|duration|marks|credits?|faculty|strength|students?|type|remarks?|batch)\b/i;

/** Finds exams in tables whose boxes are known. Works with dates down the side or along the top,
 *  one subject column or one column per branch, and date boxes that cover several rows. */
export function findInBoxes(pages: Box[][], today: string, scanned = false): Found[] {
  const settle = calendar(pages.flat().map(b => b.text), today);
  const found = new Map<string, Found>();
  const add = (text: string, when: When | null, group: string, code = "", note = "") => {
    for (const piece of papers(text)) {
      const name = tidy(cut(piece, dates(piece)));
      if (!good(name) || SKIP.test(name) || (isHeading(name) && !piece.match(COURSE))) continue;
      const title = (code && !name.includes(code) ? `${code} ${name}` : name).slice(0, 120);
      const key = title.toLowerCase() + (when?.start ?? "");
      const old = found.get(key);
      if (old) { if (group && !old.group?.includes(group) && (old.group?.length ?? 0) < 160) old.group = old.group ? `${old.group}, ${group}` : group; }
      else found.set(key, { title, start: when?.start ?? "", end: when?.end ?? "", group,
        note: when ? note || (when.guessed ? "The year wasn’t given, so please check it" : "") : "We couldn’t read this date. Type it in, then tick it" });
    }
  };
  const midX = (b: Box) => (b.x0 + b.x1) / 2, midY = (b: Box) => (b.y0 + b.y1) / 2;
  let top: { x0: number; x1: number; when: When }[] = [];
  let side: { x0: number; x1: number; heads: Box[]; last: When } | undefined;

  for (const boxes of pages) {
    const dated = boxes.flatMap(b => {
      if (OTHER.test(b.text)) return [];
      const hits = dates(b.text), when = hits.length ? settle(hits[0]) : null;
      if (!when || letters(tidy(cut(b.text, hits))) > 14) return [];
      const until = hits[1] && settle(hits[1]);       // "10/01/2027 to 12/01/2027"
      if (until && until.end > when.start && new RegExp(`${TO}$`, "i").test(b.text.slice(0, hits[1].from).slice(hits[0].to))) when.end = until.end;
      return [{ ...b, when }];
    });
    const most = (at: (b: Box) => number) => {
      const sets = new Map<number, typeof dated>();
      for (const b of dated) { const k = [...sets.keys()].find(k => Math.abs(k - at(b)) < 6) ?? at(b); sets.set(k, [...(sets.get(k) ?? []), b]); }
      return [...sets.values()].sort((a, b) => b.length - a.length)[0] ?? [];
    };
    const across = most(b => b.y0), down = most(b => b.x0);

    if (across.length >= 2 && across.length > down.length || !dated.length && top.length) {
      // Dates along the top: each subject belongs to the nearest date above it.
      const heads = dated.length ? dated : top.map(t => ({ ...t, y0: -2, y1: -1, text: "" }));
      const from = Math.min(...heads.map(h => h.x0));
      const labels = boxes.filter(b => b.x1 <= from + 6);
      for (const b of boxes) {
        if (dated.some(d => d.x0 === b.x0 && d.y0 === b.y0)) continue;
        const above = heads.filter(h => h.x0 - 3 <= midX(b) && midX(b) <= h.x1 + 3 && h.y1 <= b.y0 + 6).sort((p, q) => q.y1 - p.y1)[0];
        if (above) add(b.text, above.when, labels.filter(l => l.y0 <= midY(b) && midY(b) <= l.y1).sort((p, q) => p.x0 - q.x0).map(l => l.text).join(" · ").slice(0, 80));
      }
      if (dated.length) top = across.map(({ x0, x1, when }) => ({ x0, x1, when }));
      side = undefined;
      continue;
    }
    if (!dated.length && !side) continue;

    // Dates down the side.
    top = [];
    const col = down.length ? { x0: down[0].x0, x1: down[0].x1 } : side!;
    const inCol = (b: Box) => col.x0 - 6 <= midX(b) && midX(b) <= col.x1 + 6;
    const marks: (Box & { when: When | null; carried?: boolean })[] = dated.filter(inCol).sort((a, b) => a.y0 - b.y0);
    const firstY = marks[0]?.y0 ?? -Infinity;
    let heads = boxes.filter(b => b.y1 <= firstY + 6);
    const title = (list: Box[]) => list.filter(b => (HEAD.title.test(b.text) || /^(?:name|nomenclature)/i.test(b.text)) && !HEAD.code.test(b.text) && b.text.length < 60);
    // Only the row touching the first date is the heading; keep the last page's when this one has none.
    const lowest = Math.max(...heads.map(b => b.y1));
    heads = heads.filter(b => b.y1 > lowest - 6 || b.y0 >= lowest - 60);
    const isHead = heads.some(b => HEAD.date.test(b.text) || HEAD.title.test(b.text) || HEAD.code.test(b.text) || SIDE.test(b.text)) || (!side && heads.length > 1);
    if (!isHead && side) heads = side.heads;
    if (side && !isHead && firstY > -Infinity && boxes.some(b => b.y1 <= firstY + 6 && !inCol(b)))
      marks.unshift({ text: "", x0: col.x0, x1: col.x1, y0: -Infinity, y1: firstY, when: scanned ? null : side.last, carried: true });
    if (!marks.length && side) marks.push({ text: "", x0: col.x0, x1: col.x1, y0: -Infinity, y1: Infinity, when: scanned ? null : side.last, carried: true });
    if (scanned) for (const b of boxes) if (inCol(b) && b.y0 > firstY && !marks.some(m => m.y0 === b.y0) && /\d/.test(b.text)) marks.push({ ...b, when: null });
    marks.sort((a, b) => a.y0 - b.y0);
    // A date is often written once with empty boxes under it. In a scan an empty box may be a missed date.
    if (!scanned) marks.forEach((m, i) => { m.y1 = Math.max(m.y1, marks[i + 1]?.y0 ?? Infinity); });

    const headOf = (b: Box) => heads.filter(h => h.x0 - 3 <= midX(b) && midX(b) <= h.x1 + 3 && !HEAD.date.test(h.text)).sort((p, q) => q.y1 - p.y1)[0]?.text ?? "";
    const named = title(heads);
    for (const b of boxes) {
      if (inCol(b) || (isHead && b.y1 <= firstY + 6)) continue;
      const mark = marks.find(m => m.y0 - 3 <= midY(b) && midY(b) <= m.y1 + 3);
      if (!mark) continue;
      const head = headOf(b), beside = boxes.filter(o => o !== b && o.y0 - 3 <= midY(b) && midY(b) <= o.y1 + 3 && !inCol(o));
      // The day of the week, when given, is a free check on the date.
      const day = [mark, ...beside.filter(o => o.text.length < 40)].map(o => WEEK.findIndex(w => w.test(o.text))).find(n => n >= 0);
      const off = day !== undefined && !!mark.when && mark.when.start === mark.when.end && new Date(mark.when.start + "T00:00Z").getUTCDay() !== day;
      const note = off ? `The timetable says ${NAMES[day!]}, but this date is a ${NAMES[new Date(mark.when!.start + "T00:00Z").getUTCDay()]}. Please check it` : mark.carried && mark.when ? "The date comes from the page before, so please check it" : "";
      if (named.length) {
        if (!named.some(h => h.x0 - 3 <= midX(b) && midX(b) <= h.x1 + 3)) continue;
        const code = beside.find(o => HEAD.code.test(headOf(o)) && isCode(tidy(o.text)))?.text ?? "";
        const who = beside.filter(o => /program|branch|course|sem|year|class|section|dept|department|school|batch/i.test(headOf(o)) && !HEAD.code.test(headOf(o)) && !named.some(h => headOf(o) === h.text));
        add(b.text, mark.when, who.sort((p, q) => p.x0 - q.x0).map(o => o.text).join(" · ").slice(0, 80), code, note);
      } else if (!SIDE.test(head) && !HEAD.code.test(head) || HEAD.code.test(head) && !beside.some(o => !SIDE.test(headOf(o)) && !HEAD.code.test(headOf(o)))) {
        // A lone code right beside a name is that subject's code, even when the headings couldn't be read.
        const alone = (o?: Box) => !!o && isCode(tidy(o.text));
        const right = beside.filter(o => o.x0 > b.x0).sort((p, q) => p.x0 - q.x0)[0], left = beside.filter(o => o.x0 < b.x0).sort((p, q) => q.x0 - p.x0)[0];
        if (alone(b) && right && !alone(right) && letters(tidy(right.text)) > 4) continue;
        const code = !alone(b) && alone(left) ? tidy(left.text) : "";
        const who = beside.filter(o => /program|branch|sem|year|class|section|dept|school|batch/i.test(headOf(o)));
        add(b.text, mark.when, [head, ...who.map(o => o.text)].filter(Boolean).join(" · ").slice(0, 80), code, note);
      }
    }
    const end = marks.findLast(m => m.when)?.when;
    if (end) side = { ...col, heads, last: end };
  }
  return [...found.values()].sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : 0).slice(0, 3000);
}

/** The text with its dates taken out. */
function cut(text: string, hits: Hit[]): string {
  return [...hits].reverse().reduce((t, h) => t.slice(0, h.from) + " " + t.slice(h.to), text);
}

/** Plain text to rows: tabs, bars, commas or wide gaps separate the cells. */
export function textRows(text: string): Cell[][] {
  return text.replace(/^\uFEFF/, "").split(/\r?\n/).map(line => {
    const split = line.includes("\t") ? line.split("\t") : line.includes("|") ? line.split("|")
      : (line.match(/,(?! )/g) ?? []).length >= 2 ? line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)!.map(c => c.replace(/,$/, "").replace(/^"|"$/g, "").replaceAll('""', '"'))
        : line.split(/ {3,}/);
    return split.map((t, i) => ({ text: t, x: i * 100 }));
  });
}
