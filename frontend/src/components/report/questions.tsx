import { Check, Copy, MessageCircleQuestion } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Report } from "../../api";
import { Button } from "../ui/button";
import { Card, CardHeader, CardTitle } from "../ui/card";

export function Questions({ r }: { r: Report }) {
  const [copied, setCopied] = useState("");
  const message = useRef<HTMLParagraphElement>(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    try { await navigator.clipboard.writeText(r.questions.message); setCopied("Copied"); }
    catch {
      // Some browsers block the clipboard: select the message, then try the older way.
      getSelection()?.selectAllChildren(message.current!);
      setCopied(document.execCommand("copy") ? "Copied" : "Selected, now copy");
    }
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(""), 3000);
  }
  return <Card id="questions" aria-label="Questions to ask" className="t-enter">
    <CardHeader><CardTitle><MessageCircleQuestion aria-hidden />Questions to ask</CardTitle></CardHeader>
    {r.questions.message ? <>
      <p ref={message} className="neu-in rounded-control border bg-background p-4 text-[0.9375rem] whitespace-pre-line text-soft wrap-anywhere">{r.questions.message}</p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-4"><p className="text-sm text-muted-foreground">Written from what’s missing or unclear</p>
        <Button onClick={copy} className="min-w-42"><span className="t-swap grid" aria-hidden><Copy data-on={copied !== "Copied"} /><Check data-on={copied === "Copied"} /></span><span aria-live="polite">{copied || "Copy message"}</span></Button></div>
    </> : <p className="text-[0.9375rem] text-soft">We found every detail we look for, so there’s nothing to ask.</p>}
  </Card>;
}
