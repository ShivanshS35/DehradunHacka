import type { Report } from "../api";

export type Source = { where: string; url: string; gave: string[]; compared: boolean };
const NAMES: Record<string, string> = { deadline: "deadline", team: "team size", fee: "entry fee", venue: "venue", dates: "event dates", prize: "prizes", eligibility: "eligibility", travel: "travel and stay" };

/** Every place we read, and which answers came from it. */
export function sources(r: Report): Source[] {
  const out = new Map<string, Source>();
  const at = (where: string, url: string) => {
    if (!out.has(where)) out.set(where, { where, url, gave: [], compared: false });
    return out.get(where)!;
  };
  for (const [key, f] of Object.entries(r.facts)) if (NAMES[key]) at(f.where, f.url).gave.push(NAMES[key]);
  for (const c of r.compared) at(c.where, c.url).compared = true;
  for (const m of r.mismatches) if (!m.early) at(m.b.where, m.b.url).compared = true;
  return [...out.values()];
}

const host = (url: string) => { try { return new URL(url).host.replace(/^www\./, ""); } catch { return ""; } };

/** Only call a source official when it's the organiser's page, not the listing's own small print. */
export const sideName = (where: string, url: string, r: Report) =>
  /description/i.test(where) ? "In the description"
    : r.id === 0 || (r.official_url && host(url) === host(r.official_url)) ? "Official" : "Elsewhere";
