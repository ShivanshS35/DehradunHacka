import { useEffect, useRef, type ReactNode } from "react";
import { useCheck } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { Dock } from "./dock";
import { FestPicker } from "./fest-picker";
import { SiteHeader, useArrival } from "./site-header";

type Props = { children: ReactNode; link?: string; official?: string; bare?: boolean };

/** Every page but the first: the shared bar on top, the page, and the floating link bar.
 *  Pages that are a form are `bare`: the link bar would sit on top of what you're typing. */
export function Shell({ children, link = "", official = "", bare }: Props) {
  const c = useCheck(link, official);
  const arrive = useArrival();
  const fest = useRef<HTMLDivElement>(null);
  // The list of a fest's events is at the top of the page, so go to it.
  useEffect(() => { if (c.fest) fest.current?.scrollIntoView({ block: "center" }); }, [c.fest]);
  return <div className="flex min-h-dvh flex-col">
    <SiteHeader />
    {c.fest && <div ref={fest} className="wrap pt-6"><FestPicker fest={c.fest} pick={c.pick} /></div>}
    <main className={cn("wrap flex-1 pt-8 sm:pt-12", bare ? "pb-20" : "pb-36")}>{children}</main>
    {!bare && <Dock check={c} arrive={arrive} />}
  </div>;
}

/** The heading at the top of a page. */
export const PageHead = ({ title, children }: { title: string; children?: ReactNode }) =>
  <div className="mb-8"><h1 className="display text-4xl sm:text-5xl">{title}</h1>{children && <p className="mt-3 text-soft">{children}</p>}</div>;
