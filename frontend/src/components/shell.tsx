import type { ReactNode } from "react";
import { useCheck } from "@/lib/hooks";
import { FestPicker } from "./fest-picker";
import { LinkField, Working } from "./link-field";
import { Problem } from "./notice";
import { SiteHeader } from "./site-header";

/** Every page but the first: the shared bar with its link field, then the page. */
export function Shell({ children, link = "", official = "" }: { children: ReactNode; link?: string; official?: string }) {
  const c = useCheck(link, official);
  return <div className="flex min-h-dvh flex-col">
    <SiteHeader field={<LinkField id="link" check={c} />} />
    {(c.busy || c.error || c.fest) && <div className="wrap pt-4">{c.busy && <Working />}<Problem text={c.error} />{c.fest && <FestPicker fest={c.fest} pick={c.pick} />}</div>}
    <main className="wrap flex-1 pt-8 pb-20 sm:pt-12">{children}</main>
  </div>;
}

/** The heading at the top of a page. */
export const PageHead = ({ title, children }: { title: string; children?: ReactNode }) =>
  <div className="mb-8"><h1 className="display text-4xl sm:text-5xl">{title}</h1>{children && <p className="mt-3 text-soft">{children}</p>}</div>;
