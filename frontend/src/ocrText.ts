/** Makes the best of several OCR readings of the same small print. Pure text work, so it is easy to test. */

export type Word = { text: string; sure: number };

// Words that turn up in subject names. A shaky reading close to one of these is almost certainly it.
const WORDS = `accounting accounts acoustics administration advanced aerodynamics aerospace agriculture agronomy algebra algorithms analog analysis analytics anatomy
animal animation anthropology application applications applied arabic architecture art artificial arts assembly astronomy atomic audit auditing automata automation automobile
autonomous aviation ayurveda bank banking basic basics behaviour behavioural biochemistry bioinformatics biology biomedical biostatistics biotechnology blockchain botany brand building
business calculus capital cardiology cell cells chemical chemistry child circuit circuits civil classical climate clinical cloud coding cognitive commerce commercial communication
communications community company comparative compiler complex composition computational computer computers computing concepts concrete constitution construction consumer control
controls conversion corporate cost costing counselling criminal critical crop cryptography culture cyber data database databases decision deep democracy design designing development
devices diagnosis differential digital discrete diseases dissertation distributed drawing drug dynamics ecology economic economics economy education electrical electricity
electromagnetic electronic electronics elements embedded employability energy engine engineering engineers english entrepreneurship environment environmental enzymology equations ergonomics
essentials estimation ethics european evidence evolution examination experimental exploration fabrication family fashion fields finance financial fluid fluids food forensic forestry
formal foundation foundations fourier framework frameworks french functional functions fundamentals games general genetics geography geology geometry geotechnical german global goods
governance government graph graphics graphs green health heat heritage highway hindi history horticulture hospitality hotel housekeeping human humanities hydraulics hydrology image
immunology income india indian industrial information inorganic innovation instrumentation instruments insurance integral integrated integration intellectual intelligence interface
international internet introduction investment irrigation java journalism jurisprudence kinetics knowledge laboratory labour language languages lasers latin law laws leadership learning legal
linear linguistics literature logic logical logistics machine machinery machines macroeconomics maintenance management managerial managers manufacturing marine marketing mass material materials
mathematical mathematics measurement measurements mechanical mechanics mechatronics media medical medicinal medicine metallurgy methodology methods metrology microbiology microcontroller
microcontrollers microeconomics microprocessor microprocessors microwave mining mobile modeling modelling modern modern molecular motion movement multimedia music nanotechnology national natural
network networking networks neural nuclear numerical nursing nutrition object objectoriented operating operation operational operations optical optics optimization oral organic organisation
organisational organization organizational oriented paper parallel pathology pattern pedagogy performance personality pharmaceutical pharmaceutics pharmacognosy pharmacology pharmacy philosophy
photography physical physics physiology planning plant plants plasma policy political politics pollution polymer power practical practice practices principles probability problem problems process
processes processing processor product production professional program programming project property psychology public python quality quantitative quantum radiation radio reaction reactions
realization reasoning recognition regulatory reliability relations remote renewable research resource resources retail robotics rural safety sanskrit satellite science sciences section security
semiconductor semiconductors sensing sensors separation series service services signal signals simulation skills social society sociology software soil solid solving soft spectroscopy speech sports
spreadsheet statistical statistics steel stochastic storage strategic strategy strength structural structure structures studies study supply surgery survey surveying sustainable sustainability
switching synthesis system systems tax taxation teaching technical techniques technologies technology telecommunication testing textile theory therapy thermal thermodynamics thinking thesis tourism
toxicology trade traffic training transfer transform transforms transmission transport transportation trends turbines universal urban values vector vehicle verbal veterinary virtual vision visual
visualization waste water waves web welding welfare wildlife wireless women workshop world writing yoga zoology slot theory integrated cloud foundations realization`.split(/\s+/);
const KNOWN = new Set(WORDS);

const distance = (a: string, b: string, most: number): number => {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
};
// Letters that blur into one: "lc" and "ic" look like k, "lv" like h, "rn" like m.
const BLURS: [string, string][] = [["k", "lc"], ["k", "ic"], ["h", "lv"], ["m", "rn"], ["f", "p"], ["d", "cl"], ["h", "it"], ["u", "ti"]];

/** The known word this is a smudged form of, or the text as it was. */
export function mend({ text, sure }: Word): string {
  const parts = text.match(/^([^A-Za-z]*)([A-Za-z][A-Za-z']*)(.*)$/);
  if (!parts || sure >= 85) return text;
  const [, before, word, after] = parts, low = word.toLowerCase();
  if (low.length < 4 || KNOWN.has(low) || /\d/.test(after)) return text;
  const most = low.length < 6 ? 1 : low.length < 9 ? 2 : 3;
  const forms = [{ form: low, cost: 0 }, ...BLURS.flatMap(([a, b]) => low.includes(a) ? [{ form: low.replace(a, b), cost: 0.5 }] : [])];
  let best = "", least = most + 0.1, tied = false;
  for (const known of KNOWN) {
    const cost = Math.min(...forms.map(f => f.cost + distance(f.form, known, most)));
    if (cost < least) { least = cost; best = known; tied = false; } else if (cost === least) tied = true;
  }
  if (!best || tied) return text;
  const shaped = word === word.toUpperCase() ? best.toUpperCase() : /^[A-Z]/.test(word) ? best[0].toUpperCase() + best.slice(1) : best;
  return before + shaped + (/^[:;.,']?$/.test(after) ? after.replace(/[:;']/, "") : after);
}

const TO_DIGIT: Record<string, string> = { O: "0", Q: "0", D: "0", U: "0", I: "1", L: "1", T: "1", "|": "1", "!": "1", Z: "2", A: "4", S: "5", G: "6", B: "8" };
const TO_LETTER: Record<string, string> = { "0": "O", "1": "I", "5": "S", "8": "B", "6": "G", "2": "Z", "|": "I" };
const CODE = /^\d{0,2}[A-Z]{2,5}-?\d{3,4}[A-Z]{0,4}$/;
const shape = (t: string) => t.replace(/\d/g, "9").replace(/[A-Z]/g, "A");
/** Lines a smudged code up with the sheet's code shape, such as 99AA999AAA: one character for each place, "" where one was lost.
 *  Null when it is too far off to be a code at all. */
export function fit(text: string, form: string): string[] | null {
  const t = text.toUpperCase().replace(/[.,;:]$/, ""), n = t.length, m = form.length;
  if (Math.abs(n - m) > 3 || n < 4 || !/\d/.test(t)) return null;
  const as = (c: string, want: string) => want === "9" ? (/\d/.test(c) ? c : TO_DIGIT[c]) : want === "A" ? (/[A-Z]/.test(c) ? c : TO_LETTER[c]) : c === want ? c : undefined;
  const cost = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => i ? (j ? 0 : i) : j));
  const swap = (i: number, j: number) => { const to = as(t[i - 1], form[j - 1]); return to === undefined ? 1.2 : to === t[i - 1] ? 0 : 0.35; };
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) cost[i][j] = Math.min(cost[i - 1][j - 1] + swap(i, j), cost[i - 1][j] + 1, cost[i][j - 1] + 1);
  if (cost[n][m] > m * 0.42) return null;
  const out = Array<string>(m).fill("");
  for (let i = n, j = m; i > 0 && j > 0;) {
    if (cost[i][j] === cost[i - 1][j - 1] + swap(i, j)) { out[j - 1] = as(t[i - 1], form[j - 1]) ?? ""; i--; j--; }
    else if (cost[i][j] === cost[i - 1][j] + 1) i--; else j--;
  }
  return out;
}
/** What the sheet's codes usually have in each place: "26" at the start, say. Settles a place the readings disagree on. */
export type Codes = { form: string; usual: Map<string, number>[] };
export function codesOf(readings: Word[][][]): Codes | undefined {
  const form = codeShape(readings.flat());
  if (!form) return;
  const usual = [...form].map(() => new Map<string, number>());
  for (const box of readings) for (const words of box) { const got = words.map(w => CODE.test(w.text) ? fit(w.text, form) : null).find(Boolean); got?.forEach((c, i) => { if (c) usual[i].set(c, (usual[i].get(c) ?? 0) + 1); }); }
  return { form, usual: usual.map(u => { const all = [...u.values()].reduce((a, b) => a + b, 0) || 1; return new Map([...u].map(([c, n]) => [c, n / all])); }) };
}
/** The shape most course codes in this file share. One odd reading isn't a pattern, so it takes two. */
export function codeShape(readings: Word[][]): string {
  const tally = new Map<string, number>();
  for (const words of readings) for (const f of new Set(words.map(w => w.text.replace(/[.,;:]$/, "")).filter(t => CODE.test(t)).map(shape))) tally.set(f, (tally.get(f) ?? 0) + 1);
  const [top] = [...tally].sort((a, b) => b[1] - a[1]);
  return top && top[1] >= 2 ? top[0] : "";
}

const DATE = /^\d{1,2}(?:[-./]\d{1,2}[-./]\d{2,4}|[-./]?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-./]?(?:\d{4}|\d{2})?)$/i;

/** One reading of a box out of several: each word goes to the version most readings agree on, helped by what words, codes and dates look like. */
export function vote(readings: Word[][], codes?: Codes): string {
  const form = codes?.form ?? "";
  // A code read in two halves ("26M A101BSL") is put back together.
  const join = (r: Word[]) => r.length > 1 && form && !fit(r[0].text, form) && /\d/.test(r[0].text + r[1].text) && Math.abs(r[0].text.length + r[1].text.length - form.length) <= 1 && fit(r[0].text + r[1].text, form)
    ? [{ text: r[0].text + r[1].text, sure: Math.min(r[0].sure, r[1].sure) }, ...r.slice(2)] : r;
  const all = readings.filter(r => r.length).map(join);
  if (!all.length) return "";
  const worth = (w: Word) => {
    const t = w.text.replace(/[.,;:]$/, ""), plain = t.toLowerCase().replace(/[^a-z]/g, "");
    return w.sure + (KNOWN.has(plain) ? 60 : 0) + (DATE.test(t) && /\d/.test(t[0]) ? 80 : 0) + (form && shape(t) === form ? 60 : 0);
  };
  const mean = (r: Word[]) => r.reduce((n, w) => n + worth(w), 0) / r.length;
  // Split words ("26M ALOIBSL") lose to readings with the usual number of words.
  const sizes = new Map<number, number>(); for (const r of all) sizes.set(r.length, (sizes.get(r.length) ?? 0) + 1);
  const usual = [...sizes].sort((a, b) => b[1] - a[1] || mean(all.filter(r => r.length === b[0])[0]) - mean(all.filter(r => r.length === a[0])[0]))[0][0];
  const same = all.filter(r => r.length === usual).sort((a, b) => mean(b) - mean(a)), base = same[0];
  return base.map((_, i) => {
    const options = same.map(r => r[i]);
    if (codes && options.some(o => /\d/.test(o.text)) && !options.some(o => DATE.test(o.text))) {
      // Codes: line every reading up with the sheet's own shape, then settle each character by majority.
      const lined = [...options, ...(i ? [] : all.filter(r => r.length !== usual).map(r => r[0]))].map(o => ({ got: fit(o.text, form), sure: o.sure }));
      const good = lined.filter(l => l.got);
      if (good.length && good.length * 2 >= lined.length && !KNOWN.has(options[0].text.toLowerCase())) {
        const text = [...form].map((_, k) => {
          const n = new Map<string, number>();
          for (const { got, sure } of good) if (got![k]) n.set(got![k], (n.get(got![k]) ?? 0) + 1 + sure / 100);
          for (const [c, share] of codes.usual[k]) if (n.has(c) || !n.size) n.set(c, (n.get(c) ?? 0) + share * 1.5);
          return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
        }).join("");
        if (text.length === form.length) return text;
      }
    }
    const score = new Map<string, { n: number; word: Word }>();
    for (const o of options) { const at = score.get(o.text); if (at) at.n += 40 + o.sure * 0.3; else score.set(o.text, { n: worth(o), word: o }); }
    const { word } = [...score.values()].sort((a, b) => b.n - a.n)[0];
    return mend(word);
  }).join(" ");
}
