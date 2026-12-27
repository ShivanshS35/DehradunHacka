import { FileSearch } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, type Report } from "../../api";
import { sources } from "@/lib/sources";
import { count } from "@/lib/text";
import { External } from "../external";
import { Problem } from "../notice";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";

/** Every page we read, what it told us, and a way to add the organiser's own. */
export function SourceCard({ r }: { r: Report }) {
  const go = useNavigate();
  const [official, setOfficial] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const list = sources(r);
  const differ = r.mismatches.filter(m => !m.early).length;
  const compared = list.filter(s => s.compared).map(s => s.where);

  async function compare(e: FormEvent) {
    e.preventDefault();
    if (!official.trim() || busy) return;
    setBusy(true); setError("");
    try { go(`/report/${(await api<Report>("/check", "POST", { url: r.link, official_url: official })).id}`); setOfficial(""); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return <Card id="sources" aria-label="Sources" className="t-enter">
    <CardHeader><CardTitle><FileSearch aria-hidden />Sources</CardTitle><Badge>{count(list.length, "source")} read</Badge></CardHeader>
    <ul className="divide-y">{list.map(s => <li key={s.where} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3 first:pt-0">
      <div className="min-w-0 flex-1"><p className="text-[0.9375rem] font-medium"><External href={r.id ? s.url : undefined}>{s.where}</External></p>
        <p className="text-sm text-muted-foreground">{s.gave.length ? `Gave us ${s.gave.join(", ")}` : "Used to check the listing"}</p></div>
      {s.compared && <Badge>Compared</Badge>}</li>)}</ul>
    <p className="mt-3 text-[0.9375rem] text-soft">{differ ? `${count(differ, "difference")} found between them.` : compared.length ? `No differences found between the page and ${compared.join(", ")}.` : "There was nothing to compare this page with. Add the organiser’s own page below."}</p>
    {r.compare_note && <p className="mt-2 text-[0.9375rem] text-soft">{r.compare_note}</p>}
    {r.id > 0 && <form onSubmit={compare} className="mt-auto pt-5">
      <label htmlFor="official" className="mb-1.5 block text-sm font-medium text-soft">Compare with the organiser’s own page</label>
      <div className="flex gap-2"><Input id="official" value={official} onChange={e => setOfficial(e.target.value)} inputMode="url" autoComplete="off" placeholder="Paste its link" />
        <Button variant="outline" disabled={busy}>{busy ? "Comparing…" : "Compare"}</Button></div>
      <Problem text={error} className="mt-3" />
    </form>}
  </Card>;
}
