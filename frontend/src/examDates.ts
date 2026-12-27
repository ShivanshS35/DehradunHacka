/** Finds exams in the rows of a timetable. Knows nothing about files or the page, so it is easy to test. */

/** One piece of text and how far across the row it sits. */
export type Cell = { text: string; x: number };
export type Found = { title: string; start: string; end: string; note: string };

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
  title: /\b(?:subject|paper|course|exam(?:ination)?|title|module)s?\b(?!.*\b(?:code|date|day|time|no)\b)/i,
  code: /\bcode\b|(?:subject|paper|course)\s*(?:no|id)/i,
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
const isCode = (t: string) => /^[A-Z]{1,5}[\s-]?\d{2,5}[A-Z]?$/i.test(t);
const good = (t: string) => letters(t) >= 3 || (letters(t) >= 2 && t.length <= 4) || isCode(t);
const isHeading = (t: string) => /\b(?:time\s?-?table|date\s?-?sheet|schedule|semester|university|institute|college|department|board\s+of|instructions?|roll\s*n|name\s*:|note\s*:|examinations?\s*,?\s*(?:20\d\d|\w+\s+20\d\d)|academic\s+year|programme|reporting|candidate)\b/i.test(t);

/** `today` as yyyy-mm-dd. Rows come straight from the file, top to bottom.
 *  In a scan, a missing date may be one the OCR couldn’t read, so it is left empty and never borrowed from the row above. */
export function findExams(rows: Cell[][], today: string, scanned = false): Found[] {
  rows = rows.map(r => r.map(c => ({ ...c, text: c.text.replace(/\s+/g, " ").trim() })).filter(c => c.text)).filter(r => r.length);
  const whole = rows.map(r => r.map(c => c.text).join(" "));
  // 03/14/2027 anywhere means this file writes the month first.
  const plain = whole.filter(t => !OTHER.test(t)).flatMap(t => dates(t).flatMap(h => h.parts)).filter(p => !p.fixed);
  const monthFirst = plain.some(p => p.m > 12) && !plain.some(p => p.d > 12);
  const now = +today.slice(0, 4);
  const years = whole.filter(t => !OTHER.test(t)).flatMap(t => [...t.matchAll(/\b20\d{2}\b/g)].map(m => +m[0])).filter(y => y >= now - 1 && y <= now + 2);
  const onlyYear = new Set(years).size === 1 ? years[0] : undefined;

  function settle(hit: Hit): { start: string; end: string; guessed: boolean } | null {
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
  }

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
  return found.sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : 0).slice(0, 100);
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
