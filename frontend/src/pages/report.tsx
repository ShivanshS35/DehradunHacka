import { useEffect, useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { api, type Report } from "../api";
import { Problem } from "@/components/notice";
import { ReportSkeleton } from "@/components/report/report-skeleton";
import { ReportView } from "@/components/report/report-view";
import { PageHead, Shell } from "@/components/shell";
import { BackLink } from "@/components/site-header";
import { useTitle } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import { sample } from "../sample";

export function ReportPage() {
  const { id = "" } = useParams();
  const { key } = useLocation();      // new on every visit, so checking the same link again reloads it
  const { user } = useSession();
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    setError("");
    if (!/^\d+$/.test(id)) { setReport(undefined); return setError("We couldn't find that report."); }
    setReport(r => (String(r?.id) === id ? r : undefined));
    api<Report>(`/events/${id}`).then(r => live && setReport(r), e => live && setError(e.message));
    return () => { live = false; };
  }, [id, key, user?.email]);
  useTitle(report?.title ?? "Report");
  return <Shell link={report?.link} official={report?.official_url}>
    <BackLink />
    {error && !report && <PageHead title="Report not available" />}<Problem text={error} className="mb-6" />
    {!report && !error && <ReportSkeleton />}
    {report && <ReportView key={report.id} r={report} setReport={setReport} />}
  </Shell>;
}

export function SamplePage() {
  useTitle("Sample report");
  return <Shell><BackLink /><ReportView r={sample} /></Shell>;
}
