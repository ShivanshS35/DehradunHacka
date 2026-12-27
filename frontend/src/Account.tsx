import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ago, api, showRange, type AlertItem, type Exam, type SavedEvent, type User } from "./api";
import { Shell, useSession, useTitle } from "./shared";

function useForm(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try { await action(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return { busy, error, submit };
}
const Problem = ({ text }: { text: string }) => text ? <p className="error" role="alert">{text}</p> : null;

/** Pages that need an account. */
export function Private({ children }: { children: (user: User) => ReactNode }) {
  const { user } = useSession();
  const at = useLocation();
  if (user === undefined) return <Shell><main className="wrap"><p role="status">Loading…</p></main></Shell>;
  if (!user) return <Navigate to="/signin" state={{ from: at.pathname }} replace />;
  return <Shell>{children(user)}</Shell>;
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
  if (user) return <Navigate to={from} replace />;
  const text = { login: ["Sign in", "Sign in"], signup: ["Create your account", "Create account"], forgot: ["Reset your password", "Email me a link"] }[mode];
  return <Shell><main className="narrow"><div className="panel">
    <h1>{text[0]}</h1>
    {mode !== "forgot" && <p>Save events, add your exams, and get alerts when details change.</p>}
    <Problem text={f.error} />
    {sent ? <p className="notice" role="status">If that email has an account, a reset link is on its way.</p> :
      <form onSubmit={f.submit}>
        <label className="field">Email<input id="email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
        {mode !== "forgot" && <label className="field">Password<input id="password" type="password" required minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={e => setPassword(e.target.value)} />{mode === "signup" && <small>At least 8 characters</small>}</label>}
        <button className="btn" disabled={f.busy}>{f.busy ? "One moment…" : text[1]}</button>
      </form>}
    <div>
      <button className="link" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setSent(false); }}>{mode === "login" ? "New here? Create an account" : "I already have an account"}</button><br />
      {mode === "login" && <button className="link" onClick={() => setMode("forgot")}>Forgot your password?</button>}
      {mode === "signup" && <Link to="/privacy">What we store</Link>}
    </div>
  </div></main></Shell>;
}

export function Saved() {
  useTitle("Saved events");
  const [rows, setRows] = useState<SavedEvent[]>();
  const [error, setError] = useState("");
  const load = () => api<SavedEvent[]>("/saved").then(setRows, e => setError(e.message));
  useEffect(() => { load(); }, []);
  async function remove(id: number) {
    try { await api(`/saved/${id}`, "DELETE"); await load(); } catch (e) { setError((e as Error).message); }
  }
  const today = new Date().toLocaleDateString("en-CA");
  return <main className="wrap"><div className="ev"><h1>Saved events</h1></div><Problem text={error} />
    {rows?.length === 0 && <div className="empty"><h2>Nothing saved yet</h2><p>Check a link, then press Track changes. We’ll re-check it and alert you if something moves.</p></div>}
    <ul className="rowsx">{rows?.map(e => <li key={e.id}><div className="grow"><h2><Link to={`/report/${e.id}`}>{e.title}</Link></h2>
      <p>{[e.deadline && e.deadline < today ? "Registration closed" : e.facts.deadline && `Register by ${e.facts.deadline}`, e.facts.venue, e.facts.fee].filter(Boolean).join(" · ")}</p><p>Checked {ago(e.checked_at)}</p></div>
      {e.mismatches > 0 && <span className="tag r">{e.mismatches} mismatch{e.mismatches > 1 ? "es" : ""}</span>}
      {e.clashes > 0 && <span className="tag r">{e.clashes} clash{e.clashes > 1 ? "es" : ""}</span>}
      {e.changes > 0 && <span className="tag y">{e.changes} change{e.changes > 1 ? "s" : ""}</span>}
      <button className="btn line" onClick={() => remove(e.id)} aria-label={`Stop tracking ${e.title}`}>Remove</button></li>)}</ul></main>;
}

export function Exams() {
  useTitle("Exams");
  const [rows, setRows] = useState<Exam[]>();
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const load = async () => setRows(await api<Exam[]>("/exams"));
  const add = useForm(async () => {
    await api("/exams", "POST", { title, start, end: end || null });
    setTitle(""); setStart(""); setEnd("");
    await load();
  });
  const [error, setError] = useState("");
  useEffect(() => { load().catch(e => setError(e.message)); }, []);
  async function remove(id: number) {
    try { await api(`/exams/${id}`, "DELETE"); await load(); } catch (e) { setError((e as Error).message); }
  }
  return <main className="wrap"><div className="ev"><h1>Your exams</h1><p>We compare these with the days you’d need to attend.</p></div>
    <Problem text={add.error || error} />
    <form className="examform" onSubmit={add.submit}>
      <label className="field">Exam<input id="exam-title" required maxLength={120} value={title} onChange={e => setTitle(e.target.value)} placeholder="Maths" /></label>
      <label className="field">First day<input id="exam-start" type="date" required value={start} onChange={e => setStart(e.target.value)} /></label>
      <label className="field">Last day<input id="exam-end" type="date" min={start} value={end} onChange={e => setEnd(e.target.value)} /></label>
      <button className="btn" disabled={add.busy}>Add exam</button></form>
    {rows?.length === 0 && <div className="empty"><h2>No exams yet</h2><p>Add your exam dates above and every report will show clashes. Leave the last day empty for a one-day exam.</p></div>}
    <ul className="rowsx">{rows?.map(e => <li key={e.id}><div className="grow"><h2>{e.title}</h2><p>{showRange(e.start, e.end)}</p></div><button className="btn line" onClick={() => remove(e.id)} aria-label={`Remove ${e.title}`}>Remove</button></li>)}</ul></main>;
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
  return <main className="wrap"><div className="ev"><h1>Alerts</h1><p>{user.email_alerts && user.verified ? `Also sent to ${user.email}` : "Changes to events you track"}</p></div><Problem text={error} />
    {rows?.length === 0 && <div className="empty"><h2>No changes so far</h2><p>When a tracked event changes its deadline, fee, venue, team size, dates or prizes, it shows up here.</p></div>}
    <ul className="rowsx">{rows?.map(a => <li key={a.id} className={a.read ? "" : "new"}><div className="grow"><h2><Link to={`/report/${a.event_id}`}>{a.title}</Link></h2><p><b>{a.label}:</b> <s>{a.old}</s> → <b>{a.new}</b></p></div><p>{ago(a.at)}</p></li>)}</ul></main>;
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
  return <main className="narrow"><div className="panel"><h1>Account</h1><p>{user.email}</p>
    <Problem text={out.error || verify.error || remove.error} />
    {!user.email_alerts ? <p>Alerts appear inside HackCheck. Email alerts aren’t set up on this site yet.</p>
      : user.verified ? <p>Alerts are also sent to your email.</p>
        : sent ? <p className="notice" role="status">Check your inbox for the link.</p>
          : <button className="btn" onClick={() => verify.submit()} disabled={verify.busy}>Confirm email to get alerts there</button>}
    <button className="btn dark" onClick={() => out.submit()} disabled={out.busy}>Sign out</button>
    {!confirming ? <button className="link" onClick={() => setConfirming(true)}>Delete my account</button> :
      <form onSubmit={remove.submit}><p>This removes your account, saved events, exams and alerts. It can’t be undone.</p>
        <label className="field">Password<input id="delete-password" type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
        <button className="btn line" disabled={remove.busy}>Delete account for good</button></form>}
  </div></main>;
}

/** Landing spots for emailed links. The token sits after #, so it never reaches server logs. */
export function VerifyPage() {
  const [state, setState] = useState("");
  const [token] = useState(() => location.hash.slice(1));
  const { refresh } = useSession();
  const f = useForm(async () => { await api("/verify", "POST", { token }); setState("done"); await refresh(); });
  return <Shell><main className="narrow"><div className="panel"><h1>Confirm your email</h1><Problem text={f.error} />
    {state ? <p className="notice" role="status">Done. You’ll get alerts by email.</p> : <button className="btn" onClick={() => f.submit()} disabled={f.busy}>Confirm email</button>}</div></main></Shell>;
}

export function ResetPage() {
  const [token] = useState(() => location.hash.slice(1));
  const [password, setPassword] = useState("");
  const { refresh } = useSession();
  const go = useNavigate();
  const f = useForm(async () => { await api("/reset", "POST", { token, password }); await refresh(); go("/saved"); });
  return <Shell><main className="narrow"><div className="panel"><h1>Choose a new password</h1><Problem text={f.error} /><form onSubmit={f.submit}>
    <label className="field">New password<input id="new-password" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /><small>At least 8 characters</small></label>
    <button className="btn" disabled={f.busy}>Save password</button></form></div></main></Shell>;
}
