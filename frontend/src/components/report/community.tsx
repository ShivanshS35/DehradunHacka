import { MessagesSquare } from "lucide-react";
import type { Report } from "../../api";
import { AppIcon } from "../app-icon";
import { External } from "../external";
import { Card, CardFooter, CardHeader, CardTitle } from "../ui/card";

export function Community({ r }: { r: Report }) {
  if (!r.socials) return null;      // reports made before we looked for these
  return <Card id="community" aria-label="Community and socials" className="t-enter">
    <CardHeader><CardTitle><MessagesSquare aria-hidden />Community and socials</CardTitle></CardHeader>
    {r.socials.length ? <>
      <ul className="grid gap-x-8 sm:grid-cols-2">{r.socials.map(s => <li key={s.kind + s.link + s.name} className="flex min-w-0 gap-3 border-t py-3.5 only:col-span-full"><AppIcon kind={s.kind} className="mt-0.5 size-9 rounded-[10px]" /><div className="min-w-0">
        <p className="text-[0.9375rem] font-medium">{s.kind}</p>
        <p className="text-[0.9375rem] text-soft"><External href={r.id ? s.link : undefined}>{s.name}</External></p>
        <p className="text-sm text-muted-foreground wrap-anywhere">{s.where}</p></div></li>)}</ul>
      <CardFooter>Shared by the event or its organiser. We don’t check who runs them.{r.socials.some(s => s.kind === "WhatsApp") && " Joining a WhatsApp group can show your phone number to its members."}</CardFooter>
    </> : <p className="text-[0.9375rem] text-soft">This page doesn’t give any community or social links.</p>}
  </Card>;
}
