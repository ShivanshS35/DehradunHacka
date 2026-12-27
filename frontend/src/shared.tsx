import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { api, type Report, type User } from "./api";
import { Icon } from "./Icon";

type Session = { user: User | null | undefined; refresh: () => Promise<void> };
const SessionContext = createContext<Session>({ user: undefined, refresh: async () => {} });
export const useSession = () => useContext(SessionContext);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>();
  const refresh = async () => setUser(await api<User | null>("/me").catch(() => null));
  useEffect(() => { refresh(); }, []);
  return <SessionContext value={{ user, refresh }}>{children}</SessionContext>;
}

export function useTitle(title?: string) {
  useEffect(() => { document.title = title ? `${title} | HackCheck` : "HackCheck"; }, [title]);
}

export const Logo = () => <Link className="logo" to="/"><b><Icon name="check" /></b>HackCheck</Link>;

/** The "paste a link" form's behaviour, shared by the landing page and the top bar. */
export function useCheck(initial = "") {
  const [url, setUrl] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const go = useNavigate();
  useEffect(() => setUrl(initial), [initial]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (running.current) return;
    if (!url.trim()) return setError("Paste a link first.");
    running.current = true; setBusy(true); setError("");
    try {
      const r = await api<Report>("/check", "POST", { url });
      go(`/report/${r.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      running.current = false; setBusy(false);
    }
  }
  return { url, setUrl, busy, error, submit };
}

export function Shell({ children, link = "" }: { children: ReactNode; link?: string }) {
  const { user } = useSession();
  const c = useCheck(link);
  return <div className="app">
    <header className="top"><div className="wrap">
      <Logo />
      <form className="bar" onSubmit={c.submit}>
        <label><Icon name="link" /><input id="link" value={c.url} onChange={e => c.setUrl(e.target.value)} inputMode="url" autoComplete="off" aria-label="Hackathon link" placeholder="Paste a link" /></label>
        <button className="btn" disabled={c.busy}>{c.busy ? "Checking…" : "Check link"}</button>
      </form>
      <div className="links">
        {user ? <><NavLink to="/saved">Saved</NavLink><NavLink to="/exams">Exams</NavLink><NavLink to="/account">Account</NavLink></>
          : user === null && <NavLink to="/signin">Sign in</NavLink>}
      </div>
      {user && <Link className="bell" to="/alerts" aria-label={`Alerts, ${user.unread} new`}><Icon name="bell" />{user.unread > 0 && <em>{user.unread}</em>}</Link>}
    </div></header>
    {c.error && <div className="wrap" style={{ paddingTop: 16, width: "100%" }}><p className="error" role="alert">{c.error}</p></div>}
    {children}
  </div>;
}

export const External = ({ href, children }: { href?: string; children: ReactNode }) =>
  href ? <a href={href} target="_blank" rel="noopener noreferrer nofollow">{children}</a> : <>{children}</>;
