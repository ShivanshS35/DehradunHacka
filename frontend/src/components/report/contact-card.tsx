import { AtSign, MessageCircle } from "lucide-react";
import type { CSSProperties } from "react";
import type { Report } from "../../api";
import { jumpTo } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { AppIcon } from "../app-icon";
import { External } from "../external";
import { Button } from "../ui/button";
import { Card, CardFooter, CardHeader, CardTitle } from "../ui/card";

/** How to reach the organiser: the groups and accounts the event itself gives out. */
export function ContactCard({ r, i = 0, className }: { r: Report; i?: number; className?: string }) {
  const all = r.socials ?? [];
  const top = all.slice(0, 3);
  return <Card id="answer-contact" aria-label="Contact" style={{ "--i": i } as CSSProperties} className={cn("t-enter t-card p-4 hover:border-border-strong sm:p-4", className)}>
    <CardHeader className="mb-1.5"><CardTitle><AtSign aria-hidden />Contact</CardTitle></CardHeader>
    {r.organiser ? <p className="font-display text-base leading-snug font-bold wrap-anywhere">{r.organiser}</p> : !top.length && <p className="text-lg leading-tight text-muted-foreground">Not found</p>}
    {top.length > 0 && <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-2 text-sm pointer-coarse:gap-y-3.5">{top.map(s => <li key={s.kind + s.link + s.name} className="flex min-w-0 items-center gap-2">
      <AppIcon kind={s.kind} className="size-6 rounded-[7px]" /><span className="shrink-0 text-muted-foreground">{s.kind}</span><External href={r.id ? s.link : undefined} className="min-w-0 text-soft">{s.name}</External></li>)}</ul>}
    <CardFooter className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2">
      {all.length > top.length && <Button variant="link" className="text-sm" onClick={() => jumpTo("community")}>See all {all.length} links</Button>}
      {r.questions.message ? <Button variant="link" className="text-sm" onClick={() => jumpTo("questions")}><MessageCircle className="size-4!" aria-hidden />Message ready to send</Button>
        : !top.length && !r.organiser ? "Look for a contact on the event page." : "Shared by the event or its organiser."}
    </CardFooter>
  </Card>;
}
