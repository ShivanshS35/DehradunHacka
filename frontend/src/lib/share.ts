import type { Report } from "../api";

/** Page text goes into the message as plain words: no line breaks, and nothing WhatsApp would read as bold or code. */
const plain = (text: string, max = 110) => {
  const t = text.replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max).replace(/\s+\S*$/, "") + "…" : t;
};
const rupees = (n: number) => "₹" + n.toLocaleString("en-IN");
const SHOWN = 5;

/** The report in a few lines, for a team's group. Never mentions your exams or saved events: those are yours. */
export function shareText(r: Report, site: string): string {
  const lines: string[] = [];
  const free = (m: Report["mismatches"][number]) => m.field === "fee" && m.a.value.startsWith("Free") && !m.b.value.startsWith("Free");
  const fee = r.mismatches.filter(free), early = r.mismatches.filter(m => m.early), rest = r.mismatches.filter(m => !free(m) && !m.early);
  for (const m of fee) lines.push(m.b.value.startsWith("A later round is paid") ? "Listed as free, but a later round is paid" : `Listed as free, but the page also mentions ${plain(m.b.value)}`);
  const all = (r.prizes ?? []).reduce((n, p) => n + (p.amount ?? 0), 0), credit = (r.prizes ?? []).reduce((n, p) => n + p.credit, 0);
  if (credit > 0 && all > 0) lines.push(credit < all ? `${rupees(all)} in prizes, but only ${rupees(all - credit)} is cash` : `${rupees(all)} in prizes, but none of it is cash`);
  for (const m of early) lines.push(`${plain(m.b.where)} on ${plain(m.b.value)}, but registration stays open until ${plain(m.a.value)}`);
  for (const m of rest) lines.push(`${m.label}: ${plain(m.a.value)} in one place, ${plain(m.b.value)} in another`);
  const changed = new Set<string>();
  for (const c of r.changes) if (!changed.has(c.field)) { changed.add(c.field); lines.push(`${c.label} changed from ${plain(c.old)} to ${plain(c.new)}`); }
  const more = lines.length - SHOWN;
  const found = more > 0 ? [...lines.slice(0, SHOWN), `${more} more in the report`] : [...lines];
  const missing = [...r.questions.missing.map(m => m.toLowerCase()), ...(r.places?.length && !r.places.some(p => p.exact) ? ["exact venue"] : [])];
  if (missing.length) found.push(`Not stated: ${missing.join(", ")}`);
  if (!lines.length) found.unshift(r.compared.length ? "No mismatches found" : "Only one source to check, so nothing to compare");
  if (r.facts.deadline) found.push(`Registration closes: ${plain(r.facts.deadline.value)}`);

  const day = new Date(r.checked_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const event = /^https?:\/\//i.test(r.url) ? `\nEvent page: ${r.url}` : "";
  return `*${plain(r.title)}*${lines.length ? ": check before you register" : ""}\n${found.map(l => `• ${l}`).join("\n")}\nChecked on ${day}\n\nFull report: ${site}/report/${r.id}${event}`;
}

/** Opens WhatsApp with the message written. The student picks who gets it and presses send. */
export const whatsapp = (text: string) => "https://wa.me/?text=" + encodeURIComponent(text);
