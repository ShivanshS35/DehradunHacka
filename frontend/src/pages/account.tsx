import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { ago, api, type AlertItem, type SavedEvent, type User } from "../api";
import { Empty, Notice, Problem } from "@/components/notice";
import { PageHead, Shell } from "@/components/shell";
import { backTo } from "@/components/site-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useTitle } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import { count } from "@/lib/text";
import { cn } from "@/lib/utils";

export function useForm(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try { await action(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return { busy, error, submit, clear: () => setError("") };
}

export const Loading = () => <div role="status" className="t-skeleton divide-y border-y"><span className="sr-only">Loading…</span>
  {[0, 1, 2].map(i => <div key={i} className="py-5"><Skeleton className="h-6 w-2/5" /><Skeleton className="mt-2.5 h-4 w-3/5" /></div>)}</div>;
export const Rows = ({ children }: { children: ReactNode }) => <ul className="divide-y border-y empty:hidden">{children}</ul>;
export const Row = ({ children, className }: { children: ReactNode; className?: string }) => <li className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 py-5", className)}>{children}</li>;
const rowLink = "rounded-md text-lg leading-snug font-semibold wrap-anywhere link-line decoration-transparent";
/** A small page with one thing to do. */
export const Panel = ({ title, children }: { title: string; children: ReactNode }) =>
  <div className="mx-auto grid max-w-md gap-5 neu rounded-card border bg-card p-6 sm:mt-6 sm:p-8"><h1 className="display text-4xl">{title}</h1>{children}</div>;

/** Pages that need an account. */
export function Private({ children, bare }: { children: (user: User) => ReactNode; bare?: boolean }) {
  const { user } = useSession();
  const at = useLocation();
  if (user === undefined) return <Shell bare={bare}><Loading /></Shell>;
  if (!user) return <Navigate to="/signin" state={{ from: at.pathname }} replace />;
  return <Shell bare={bare}>{children(user)}</Shell>;
}

export function SignIn() {
  useTitle("Sign in");
  const { user, refresh } = useSession();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/saved";
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const f = useForm(async () => {
    if (mode === "forgot") { await api("/forgot", "POST", { email }); return setSent(true); }
    await api("/" + mode, "POST", { email, password });
    await refresh();
  });
  const change = (to: typeof mode) => { setMode(to); setSent(false); f.clear(); };
  if (user) return <Navigate to={from} replace />;
  const text = { login: ["Sign in", "Sign in"], signup: ["Create your account", "Create account"], forgot: ["Reset your password", "Email me a link"] }[mode];
  return <Shell bare><Panel title={text[0]}>
    {mode !== "forgot" && <p className="-mt-2 text-soft">Save events, add your exams, and get alerts when details change.</p>}
    <Problem text={f.error} />
    {sent ? <Notice>If that email has an account, a reset link is on its way.</Notice> :
      <form onSubmit={f.submit} className="grid gap-4">
        <Field label="Email"><Input id="email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></Field>
        {mode !== "forgot" && <Field label="Password" hint={mode === "signup" ? "At least 8 characters" : undefined}><Input id="password" type="password" required minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={e => setPassword(e.target.value)} /></Field>}
        <Button disabled={f.busy} className="mt-1">{f.busy ? "One moment…" : text[1]}</Button>
      </form>}
    <div className="flex flex-col items-start gap-3 border-t pt-5">
      <Button variant="link" onClick={() => change(mode === "login" ? "signup" : "login")}>{mode === "login" ? "New here? Create an account" : "I already have an account"}</Button>
      {mode === "login" && <Button variant="link" onClick={() => change("forgot")}>Forgot your password?</Button>}
      {mode === "signup" && <Button asChild variant="link"><Link to="/privacy">What we store</Link></Button>}
    </div>
  </Panel></Shell>;
}

export function Saved() {
  useTitle("Saved events");
  const [rows, setRows] = useState<SavedEvent[]>();
  const [error, setError] = useState("");
  const load = () => api<SavedEvent[]>("/saved").then(setRows, e => setError(e.message));
  useEffect(() => { load(); }, []);
  async function remove(id: number) {
    setError("");
    try { await api(`/saved/${id}`, "DELETE"); await load(); } catch (e) { setError((e as Error).message); }
  }
  const today = new Date().toLocaleDateString("en-CA");
  return <><PageHead title="Saved events" /><Problem text={error} className="mb-6" />
    {!rows && !error && <Loading />}
    {rows?.length === 0 && <Empty title="Nothing saved yet">Check a link, then press Track changes. We’ll re-check it and alert you if something moves.</Empty>}
    <Rows>{rows?.map(e => <Row key={e.id}><div className="min-w-0 flex-1 basis-72"><h2><Link className={rowLink} to={`/report/${e.id}`} state={backTo("/saved", "Back to saved events")}>{e.title}</Link></h2>
      <p className="mt-1 flex flex-wrap gap-x-5 text-[0.9375rem] text-soft">
        {e.deadline && e.deadline < today ? <span className="text-critical">Registration closed</span> : e.facts.deadline && <span>Register by <span className="data">{e.facts.deadline}</span></span>}
        {e.facts.venue && <span>{e.facts.venue}</span>}{e.facts.fee && <span>{e.facts.fee}</span>}</p>
      <p className="mt-0.5 text-sm text-muted-foreground">Checked {ago(e.checked_at)}</p></div>
      {(e.mismatches > 0 || e.clashes > 0 || e.changes > 0) && <div className="flex flex-wrap gap-1.5">
        {e.clashes > 0 && <Badge tone="critical">{count(e.clashes, "clash", "clashes")}</Badge>}
        {e.mismatches > 0 && <Badge tone="mismatch">{count(e.mismatches, "mismatch", "mismatches")}</Badge>}
        {e.changes > 0 && <Badge tone="mismatch">{count(e.changes, "change")}</Badge>}</div>}
      <Button variant="outline" onClick={() => remove(e.id)} aria-label={`Stop tracking ${e.title}`}>Remove</Button></Row>)}</Rows></>;
}

export function Alerts({ user }: { user: User }) {
  useTitle("Alerts");
  const { refresh } = useSession();
  const [rows, setRows] = useState<AlertItem[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    api<AlertItem[]>("/alerts").then(async r => {
      setRows(r);
      if (r.some(a => !a.read)) { await api("/alerts/read", "POST"); await refresh(); }
    }).catch(e => setError(e.message));
  }, []);
  return <><PageHead title="Alerts">{user.email_alerts && user.verified ? `Also sent to ${user.email}` : "Changes to events you track"}</PageHead><Problem text={error} className="mb-6" />
    {!rows && !error && <Loading />}
    {rows?.length === 0 && <Empty title="No changes so far">When a tracked event changes its deadline, fee, venue, team size, dates or prizes, it shows up here.</Empty>}
    <Rows>{rows?.map(a => <Row key={a.id}><div className="min-w-0 flex-1 basis-72">
      <h2 className="flex flex-wrap items-center gap-x-3 gap-y-1"><Link className={rowLink} to={`/report/${a.event_id}`} state={backTo("/alerts", "Back to alerts")}>{a.title}</Link>{!a.read && <Badge tone="mismatch">New</Badge>}</h2>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[0.9375rem] wrap-anywhere"><span className="text-soft">{a.label}</span><s className="text-muted-foreground"><span className="sr-only">was </span>{a.old}</s><ArrowRight className="size-3.5 shrink-0 text-mismatch" aria-hidden /><span className="font-medium"><span className="sr-only">now </span>{a.new}</span></p></div>
      <p className="text-sm text-muted-foreground">{ago(a.at)}</p></Row>)}</Rows></>;
}

export function AccountPage({ user }: { user: User }) {
  useTitle("Account");
  const { refresh } = useSession();
  const go = useNavigate();
  const [sent, setSent] = useState(false);
  const [password, setPassword] = useState("");
  const [confirming, setConfirming] = useState(false);
  const out = useForm(async () => { await api("/logout", "POST"); go("/"); await refresh(); });
  const verify = useForm(async () => { await api("/verify/send", "POST"); setSent(true); });
  const remove = useForm(async () => { await api("/me", "DELETE", { email: user.email, password }); go("/"); await refresh(); });
  return <Panel title="Account"><p className="-mt-2 text-soft wrap-anywhere">{user.email}</p>
    <Problem text={out.error || verify.error || remove.error} />
    {!user.email_alerts ? <p className="text-soft">Alerts appear inside HackCheck. Email alerts aren’t set up on this site yet.</p>
      : user.verified ? <p className="text-soft">Alerts are also sent to your email.</p>
        : sent ? <Notice>Check your inbox for the link.</Notice>
          : <Button onClick={() => verify.submit()} disabled={verify.busy}>Confirm email to get alerts there</Button>}
    <Button variant="outline" onClick={() => out.submit()} disabled={out.busy}>Sign out</Button>
    <div className="border-t pt-5">{!confirming ? <Button variant="link" className="text-critical" onClick={() => setConfirming(true)}>Delete my account</Button> :
      <form onSubmit={remove.submit} className="t-enter grid gap-4"><p className="text-soft">This removes your account, saved events, exams and alerts. It can’t be undone.</p>
        <Field label="Password"><Input id="delete-password" type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>
        <Button variant="destructive" disabled={remove.busy}>Delete account for good</Button></form>}</div>
  </Panel>;
}

/** Landing spots for emailed links. The token sits after #, so it never reaches server logs. */
export function VerifyPage() {
  useTitle("Confirm your email");
  const [state, setState] = useState("");
  const [token] = useState(() => location.hash.slice(1));
  const { refresh } = useSession();
  const f = useForm(async () => { await api("/verify", "POST", { token }); setState("done"); await refresh(); });
  return <Shell bare><Panel title="Confirm your email"><Problem text={f.error} />
    {state ? <Notice>Done. You’ll get alerts by email.</Notice> : <Button onClick={() => f.submit()} disabled={f.busy}>Confirm email</Button>}</Panel></Shell>;
}

export function ResetPage() {
  useTitle("Choose a new password");
  const [token] = useState(() => location.hash.slice(1));
  const [password, setPassword] = useState("");
  const { refresh } = useSession();
  const go = useNavigate();
  const f = useForm(async () => { await api("/reset", "POST", { token, password }); await refresh(); go("/saved"); });
  return <Shell bare><Panel title="Choose a new password"><Problem text={f.error} /><form onSubmit={f.submit} className="grid gap-4">
    <Field label="New password" hint="At least 8 characters"><Input id="new-password" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>
    <Button disabled={f.busy}>Save password</Button></form></Panel></Shell>;
}
