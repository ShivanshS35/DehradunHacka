import { Skeleton } from "../ui/skeleton";

/** The report's own shape, so nothing jumps when it arrives. */
export const ReportSkeleton = () => <div className="t-skeleton" role="status">
  <span className="sr-only">Loading the report…</span>
  <Skeleton className="h-11 w-3/5 max-w-lg" /><Skeleton className="mt-4 h-6 w-44" />
  <div className="mt-8 neu rounded-card border bg-card p-6"><Skeleton className="h-8 w-72 max-w-full" /><Skeleton className="mt-3 h-5 w-96 max-w-full" /><div className="mt-5 flex gap-2"><Skeleton className="h-11 w-36" /><Skeleton className="h-11 w-28" /></div></div>
  <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-12">{[5, 7, 7, 5, 5, 7].map((w, i) =>
    <div key={i} className={`min-h-40 neu rounded-card border bg-card p-6 ${w === 5 ? "lg:col-span-5" : "lg:col-span-7"}`}><Skeleton className="h-5 w-28" /><Skeleton className="mt-6 h-8 w-1/2" /><Skeleton className="mt-5 h-4 w-24" /></div>)}</div>
</div>;
