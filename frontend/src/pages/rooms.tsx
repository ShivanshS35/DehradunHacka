import { ArrowRight, CalendarDays, Check, Copy, Crown, MessageCircle, MessagesSquare, Plus, Trash2, UsersRound, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ago, api, showRange, type Fest } from "../api";
import { FestPicker } from "@/components/fest-picker";
import { Empty, Notice, Problem } from "@/components/notice";
import { PageHead } from "@/components/shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { useTitle } from "@/lib/hooks";
import { comingUp, inviteCode, isClosed, links, pause, standing, type Choice, type Room, type RoomItem, type RoomRow } from "@/lib/rooms";
import { whatsapp } from "@/lib/share";
import { count } from "@/lib/text";
import { cn } from "@/lib/utils";
import { Loading, Panel, Row, Rows, useForm } from "./account";

const today = () => new Date().toLocaleDateString("en-CA");
const NAME_KEY = "hackcheck:room-name";
const lastName = () => { try { return localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; } };
const keepName = (name: string) => { try { localStorage.setItem(NAME_KEY, name); } catch { /* storage is blocked, so they type it again */ } };

const YourName = ({ value, set }: { value: string; set: (v: string) => void }) =>
  <Field label="Your name in this room" hint="Your team sees this, never your email."><Input required maxLength={30} autoComplete="nickname" value={value} onChange={e => set(e.target.value)} /></Field>;

/** All your rooms, and the two ways into a new one. */
export function Rooms() {
  useTitle("Team rooms");
  const go = useNavigate();
  const [rows, setRows] = useState<RoomRow[]>();
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [mine, setMine] = useState(lastName);
  const [invite, setInvite] = useState("");
  useEffect(() => { api<RoomRow[]>("/rooms").then(setRows, e => setError(e.message)); }, []);
  const create = useForm(async () => { const { id } = await api<{ id: number }>("/rooms", "POST", { name, display_name: mine }); keepName(mine); go(`/rooms/${id}`); });
  const join = useForm(async () => { const code = inviteCode(invite); if (!code) throw new Error("That doesn’t look like an invite link."); go(`/join/${code}`); });
  return <><PageHead title="Team rooms">Collect hackathons with your team, see who’s free, and decide together.</PageHead><Problem text={error} className="mb-6" />
    {!rows && !error && <Loading />}
    {rows && rows.length > 0 && <Rows>{rows.map(r => <Row key={r.id}><div className="min-w-0 flex-1 basis-60"><h2><Link className="rounded-md text-lg leading-snug font-semibold wrap-anywhere link-line decoration-transparent" to={`/rooms/${r.id}`}>{r.name}</Link></h2>
      <p className="mt-1 text-[0.9375rem] text-soft">{count(r.members, "person", "people")} · {count(r.events, "hackathon")}</p></div>
      {r.unread > 0 && <Badge tone="mismatch"><MessagesSquare aria-hidden />{r.unread} new</Badge>}
      <Button asChild variant="outline"><Link to={`/rooms/${r.id}`} aria-label={`Open ${r.name}`}>Open<ArrowRight aria-hidden /></Link></Button></Row>)}</Rows>}
    {rows && <div className="mt-8 grid items-start gap-3 md:grid-cols-2">
      <Card><CardHeader><CardTitle><Plus aria-hidden />Create a room</CardTitle></CardHeader>
        <form onSubmit={create.submit} className="grid gap-4"><Problem text={create.error} />
          <Field label="Room name"><Input required maxLength={60} placeholder="Team Squirtle" value={name} onChange={e => setName(e.target.value)} /></Field>
          <YourName value={mine} set={setMine} /><Button disabled={create.busy}>Create room</Button></form></Card>
      <Card><CardHeader><CardTitle><UsersRound aria-hidden />Join a room</CardTitle></CardHeader>
        <form onSubmit={join.submit} className="grid gap-4"><Problem text={join.error} />
          <Field label="Invite link" hint="Ask a teammate to send you theirs."><Input required value={invite} onChange={e => setInvite(e.target.value)} /></Field>
          <Button variant="outline" disabled={join.busy}>Continue</Button></form></Card>
    </div>}</>;
}

/** Where an invite link lands. Shows what you're joining before you do. */
export function JoinRoom() {
  useTitle("Join a room");
  const { code = "" } = useParams();
  const go = useNavigate();
  const [room, setRoom] = useState<{ id: number; name: string; members: number; joined: boolean }>();
  const [error, setError] = useState("");
  const [mine, setMine] = useState(lastName);
  useEffect(() => { api<NonNullable<typeof room>>(`/join/${encodeURIComponent(code)}`).then(r => r.joined ? go(`/rooms/${r.id}`, { replace: true }) : setRoom(r), e => setError(e.message)); }, [code]);
  const join = useForm(async () => { const { id } = await api<{ id: number }>(`/join/${encodeURIComponent(code)}`, "POST", { display_name: mine }); keepName(mine); go(`/rooms/${id}`, { replace: true }); });
  if (error) return <Panel title="Can’t join"><Problem text={error} /><Button asChild variant="outline"><Link to="/rooms">Your rooms</Link></Button></Panel>;
  if (!room || room.joined) return <Loading />;
  return <Panel title={`Join ${room.name}`}><p className="-mt-2 text-soft">{count(room.members, "person", "people")} in this room. Only join if you know who sent the link.</p>
    <form onSubmit={join.submit} className="grid gap-4"><Problem text={join.error} /><YourName value={mine} set={setMine} /><Button disabled={join.busy}>Join room</Button></form></Panel>;
}

const CHOICES: [Choice, string, string][] = [["in", "In", "border-verified bg-verified-tint text-verified"], ["maybe", "Maybe", "border-mismatch bg-mismatch-tint text-mismatch"], ["cant", "Can’t", "border-critical bg-critical-tint text-critical"]];
/** Sends a change. `now` shows it straight away, before the server has answered. */
type Act = (path: string, method: string, body?: unknown, now?: (r: Room) => Room) => Promise<boolean>;

function Thread({ room, about, act, empty }: { room: Room; about: number | null; act: Act; empty: string }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const list = room.messages.filter(m => m.about === about);
  const names = new Map(room.members.map(m => [m.id, m.name]));
  const box = useRef<HTMLUListElement>(null);
  const atEnd = useRef(true);
  const last = list.at(-1)?.id;
  // Follow the talk, unless they've scrolled up to read.
  useEffect(() => { const el = box.current; if (el && atEnd.current) el.scrollTop = el.scrollHeight; }, [last]);
  async function send(e?: FormEvent) {
    e?.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true); atEnd.current = true;
    if (await act("/messages", "POST", { text, about })) setText("");
    setBusy(false);
  }
  const key = (e: KeyboardEvent) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(hover: hover)").matches) { e.preventDefault(); send(); } };
  return <div className="grid gap-3">
    {list.length ? <ul ref={box} tabIndex={0} aria-label="Messages" onScroll={e => { const el = e.currentTarget; atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }} className="grid max-h-80 content-start gap-3 overflow-y-auto pr-1">{list.map(m => {
      const me = m.by === room.me;
      return <li key={m.id} className={cn("group/msg w-fit max-w-[88%] rounded-control px-3.5 py-2", me ? "ml-auto bg-mismatch-tint" : "bg-raised")}>
        <p className="flex items-center gap-2 text-sm"><b className="min-w-0 truncate font-semibold">{me ? "You" : names.get(m.by)}</b><time className="shrink-0 text-muted-foreground" dateTime={m.at}>{ago(m.at)}</time>
          {(me || room.owner) && <button type="button" onClick={() => act(`/messages/${m.id}`, "DELETE")} aria-label={`Delete message: ${m.text.slice(0, 40)}`} className="-my-1 -mr-2 ml-auto grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:text-critical"><Trash2 className="size-3.5" aria-hidden /></button>}</p>
        <p className="text-[0.9375rem] whitespace-pre-wrap wrap-anywhere">{links(m.text).map(({ part, link }, i) => link ? <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow" className="link-line">{part}</a> : part)}</p></li>; })}</ul>
      : <p className="text-[0.9375rem] text-soft">{empty}</p>}
    <form onSubmit={send} className="flex items-end gap-2">
      <textarea aria-label="Write a message" rows={1} maxLength={500} placeholder="Write a message" value={text} onChange={e => setText(e.target.value)} onKeyDown={key}
        className="field-sizing-content max-h-36 min-h-11 w-full min-w-0 resize-none rounded-control border border-input bg-background px-3.5 py-2.5 text-base leading-6 placeholder:text-muted-foreground focus-visible:border-foreground focus-visible:outline-1 focus-visible:outline-offset-0" />
      <Button disabled={busy || !text.trim()}>Send</Button></form>
  </div>;
}

function Hackathon({ room, e, act }: { room: Room; e: RoomItem; act: Act }) {
  const [open, setOpen] = useState(false);
  const mine = e.votes[room.me], state = standing(e, room.members, today()), talk = room.messages.filter(m => m.about === e.id).length;
  const who = (ids: number[]) => ids.map(id => id === room.me ? "You" : room.members.find(m => m.id === id)!.name).join(", ");
  const voted = (c: Choice) => room.members.filter(m => e.votes[m.id] === c).map(m => m.id);
  const around = (s: string) => room.members.filter(m => e.around[m.id] === s).map(m => m.id);
  const quiet = room.members.filter(m => !e.around[m.id]).map(m => m.id);
  const known = [["Busy", around("busy")], ["Free", around("free")], ["No exams added", around("no exams")]] as const;
  const added = room.members.find(m => m.id === e.added_by);
  function pickOne(c: Choice) {
    const choice = mine === c ? null : c, { [room.me]: _, ...others } = e.votes;
    act(`/events/${e.id}/vote`, "PUT", { choice }, r => ({ ...r, events: r.events.map(x => x.id === e.id ? { ...x, votes: choice ? { ...others, [r.me]: choice } : others } : x) }));
  }
  return <Card aria-label={e.title} className={cn(isClosed(e, today()) && "opacity-75")}>
    <div className="flex items-start justify-between gap-3"><div className="min-w-0">
      <h3 className="font-display text-xl leading-tight font-bold wrap-anywhere"><Link to={`/report/${e.event_id}`} className="rounded-md link-line decoration-transparent">{e.title}</Link></h3>
      <p className="mt-1 text-sm text-muted-foreground">{e.organiser && `by ${e.organiser} · `}Added by {added ? added.id === room.me ? "you" : added.name : "someone who left"}</p></div>
      {(room.owner || e.added_by === room.me) && <Button variant="ghost" size="icon" className="-mt-2 -mr-2" onClick={() => act(`/events/${e.id}`, "DELETE")} aria-label={`Remove ${e.title}`}><X aria-hidden /></Button>}</div>
    <div className="mt-3 flex flex-wrap gap-1.5 empty:hidden">{state && <Badge tone={state.tone}>{state.text}</Badge>}{e.extra_cost && <Badge tone="critical">Extra cost</Badge>}
      {e.mismatches - Number(e.extra_cost) > 0 && <Badge tone="mismatch">{count(e.mismatches - Number(e.extra_cost), "thing", "things")} to check</Badge>}</div>
    <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[0.9375rem] sm:grid-cols-4">{([["deadline", "Register by"], ["dates", "Dates"], ["fee", "Fee"], ["venue", "Venue"]] as const).map(([k, label]) =>
      <div key={k}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="font-medium wrap-anywhere">{k === "fee" && e.extra_cost ? "Free at first, then more to pay" : e.facts[k] ?? "Not found"}</dd></div>)}</dl>
    <div className="mt-5 border-t pt-4"><div role="group" aria-label={`Your answer for ${e.title}`} className="flex flex-wrap gap-2">{CHOICES.map(([c, label, on]) =>
      <Button key={c} variant="outline" aria-pressed={mine === c} className={cn("min-w-20 max-sm:min-w-0 max-sm:flex-1 max-sm:px-2", mine === c && on)} onClick={() => pickOne(c)}>{mine === c && <Check aria-hidden />}{label}{voted(c).length > 0 && <span className="data">{voted(c).length}</span>}</Button>)}</div>
      <ul className="mt-3 grid gap-1 text-[0.9375rem] text-soft">{CHOICES.filter(([c]) => voted(c).length).map(([c, label]) => <li key={c} className="wrap-anywhere"><b className="font-semibold text-foreground">{label}:</b> {who(voted(c))}</li>)}</ul>
      {e.days.length > 0 && Object.keys(e.around).length > 0 && <p className="mt-3 text-[0.9375rem] text-soft"><CalendarDays className="mr-1.5 inline size-4 -translate-y-px text-muted-foreground" aria-hidden />
        {known.filter(([, ids]) => ids.length).map(([label, ids]) => <span key={label} className="mr-3 wrap-anywhere"><b className={cn("font-semibold", label === "Busy" ? "text-critical" : label === "Free" ? "text-verified" : "text-foreground")}>{label}:</b> {who([...ids])}</span>)}{quiet.length > 0 && <span className="wrap-anywhere">Not shared: {who(quiet)}</span>}</p>}
    </div>
    <div className="mt-4 border-t pt-3"><Button variant="ghost" className="-ml-3 px-3" aria-expanded={open} onClick={() => setOpen(!open)}><MessageCircle aria-hidden />{talk ? count(talk, "comment") : "Comment"}</Button>
      {open && <div className="mt-2"><Thread room={room} about={e.id} act={act} empty="No comments yet." /></div>}</div>
  </Card>;
}

function Invite({ room, act }: { room: Room; act: Act }) {
  const link = `${location.origin}/join/${room.code}`;
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  async function copy() { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { field.current?.select(); } }
  return <div className="grid gap-2 border-t pt-4"><Field label="Invite link" hint="Anyone with this link can join, so send it only to your team."><Input ref={field} readOnly value={link} onFocus={e => e.target.select()} /></Field>
    <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={copy}>{copied ? <Check aria-hidden /> : <Copy aria-hidden />}<span aria-live="polite">{copied ? "Copied" : "Copy"}</span></Button>
      <Button asChild variant="outline"><a href={whatsapp(`Join our hackathon room “${room.name}” on HackCheck: ${link}`)} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden />WhatsApp</a></Button>
      {room.owner && <Button variant="ghost" onClick={() => act("/code", "POST")}>New link</Button>}</div></div>;
}

function People({ room, act }: { room: Room; act: Act }) {
  const go = useNavigate();
  const [asking, setAsking] = useState<number | "room" | null>(null);
  const target = room.members.find(m => m.id === asking), self = asking === room.me;
  async function confirm() {
    const ok = asking === "room" ? await act("", "DELETE") : await act(`/members/${asking}`, "DELETE");
    if (ok && (asking === "room" || self)) go("/rooms"); else setAsking(null);
  }
  return <Card aria-label="People"><CardHeader><CardTitle><UsersRound aria-hidden />People</CardTitle><span className="data text-sm text-muted-foreground">{room.members.length} of 10</span></CardHeader>
    <ul className="mb-4 grid gap-1">{room.members.map(m => <li key={m.id} className="flex min-h-11 items-center gap-2"><span className="min-w-0 truncate font-medium">{m.name}</span>{m.id === room.me && <span className="text-sm text-muted-foreground">(you)</span>}
      {m.owner && <Crown className="size-4 shrink-0 text-mismatch" role="img" aria-label="Runs the room" />}
      {room.owner && m.id !== room.me && <Button variant="ghost" size="icon" className="-mr-2 ml-auto" onClick={() => setAsking(m.id)} aria-label={`Remove ${m.name}`}><X aria-hidden /></Button>}</li>)}</ul>
    <label className="mb-4 flex cursor-pointer items-start gap-3 border-t pt-4 text-[0.9375rem]"><input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--navy)]" checked={room.share_busy} onChange={e => { const on = e.target.checked; act("/me", "PUT", { share_busy: on }, r => ({ ...r, share_busy: on })); }} />
      <span><b className="font-semibold">Show my team when I’m busy</b><span className="mt-0.5 block text-sm text-soft">They see “busy” or “free” for each hackathon, never your exams. <Link to="/exams" className="link-line">Add exams</Link></span></span></label>
    <Invite room={room} act={act} />
    <div className="mt-4 border-t pt-3">{asking === null ? <div className="flex flex-wrap gap-x-5"><Button variant="link" className="text-critical" onClick={() => setAsking(room.me)}>Leave room</Button>{room.owner && <Button variant="link" className="text-critical" onClick={() => setAsking("room")}>Delete room</Button>}</div>
      : <div className="t-enter grid gap-3" role="alert"><p className="text-[0.9375rem] text-soft">{asking === "room" ? "This deletes the room and everything in it, for everyone. It can’t be undone."
        : self ? `This removes your votes and messages from the room.${room.members.length === 1 ? " You’re the last one here, so the room is deleted too." : room.owner ? " Someone else will run the room." : ""}`
          : `This removes ${target?.name ?? "them"}, with their votes and messages, and changes the invite link.`}</p>
        <div className="flex gap-2"><Button variant="destructive" onClick={confirm}>{asking === "room" ? "Delete room" : self ? "Leave room" : "Remove"}</Button><Button variant="ghost" onClick={() => setAsking(null)}>Cancel</Button></div></div>}</div>
  </Card>;
}

function AddHackathon({ room, reload }: { room: Room; reload: () => Promise<void> }) {
  const [url, setUrl] = useState("");
  const [fest, setFest] = useState<Fest>();
  const wanted = useRef("");
  const f = useForm(async () => {
    setFest(undefined);
    const r = await api<{ fest?: Fest }>(`/rooms/${room.id}/events`, "POST", { url: wanted.current || url });
    if (r.fest) return setFest(r.fest);
    setUrl(""); await reload();
  });
  const pick = (link: string) => { wanted.current = link; f.submit().finally(() => { wanted.current = ""; }); };
  return <div className="grid gap-3"><form onSubmit={f.submit} className="flex flex-wrap items-end gap-2">
    <Field label="Add a hackathon to this room" className="min-w-0 flex-[1_1_15rem]"><Input inputMode="url" required placeholder="Paste a hackathon link" className="bg-card" value={url} onChange={e => setUrl(e.target.value)} /></Field><Button disabled={f.busy}>{f.busy ? "Checking…" : <><Plus aria-hidden />Add</>}</Button></form>
    <Problem text={f.error} />{fest && <FestPicker fest={fest} pick={pick} />}</div>;
}

export function RoomPage() {
  const { id = "" } = useParams();
  const [room, setRoom] = useState<Room>();
  const [error, setError] = useState("");
  const [lost, setLost] = useState("");
  const turn = useRef(0);
  const active = useRef(0);      // when they last did something, or something new arrived
  useTitle(room?.name ?? "Room");
  const load = useCallback(async () => {
    const mine = ++turn.current;      // an older answer must never replace a newer one
    try { const r = await api<Room>(`/rooms/${id}`); if (mine === turn.current) { setRoom(r); setLost(""); } }
    catch (e) { if (mine === turn.current) setLost((e as Error).message); }
  }, [id]);
  // Looks for news every few seconds while someone is using the page, less often when it goes quiet, and not at all when it's left open.
  useEffect(() => {
    setRoom(undefined); load();
    let asked = Date.now(); active.current = asked;
    const look = () => { asked = Date.now(); load(); };
    const tick = setInterval(() => { const wait = pause(Date.now() - active.current); if (!document.hidden && wait && Date.now() - asked >= wait - 100) look(); }, 1000);
    const back = () => { if (document.hidden) return; const slow = pause(Date.now() - active.current) !== 5000; active.current = Date.now(); if (slow || Date.now() - asked >= 5000) look(); };
    const signs = ["pointerdown", "pointermove", "keydown", "scroll"];
    signs.forEach(s => addEventListener(s, back, { passive: true })); document.addEventListener("visibilitychange", back);
    return () => { clearInterval(tick); signs.forEach(s => removeEventListener(s, back)); document.removeEventListener("visibilitychange", back); turn.current++; };
  }, [load]);
  const last = room?.messages.at(-1)?.id;
  useEffect(() => { active.current = Date.now(); }, [last]);
  useEffect(() => { if (last && !document.hidden) api(`/rooms/${id}/read`, "PUT", { to: last }).catch(() => {}); }, [last, id]);
  const act: Act = async (path, method, body, now) => {
    setError("");
    if (now) { turn.current++; setRoom(r => r && now(r)); }
    try { await api(`/rooms/${id}${path}`, method, body); if (!(method === "DELETE" && (path === "" || path === `/members/${room?.me}`))) await load(); return true; }
    catch (e) { if (now) await load(); setError((e as Error).message); return false; }
  };
  if (!room) return lost ? <Panel title="Room not available"><Problem text={lost} /><Button asChild variant="outline"><Link to="/rooms">Your rooms</Link></Button></Panel> : <Loading />;
  const next = comingUp(room.events, today()).slice(0, 6);
  return <><PageHead title={room.name}>{count(room.members.length, "person", "people")} · {count(room.events.length, "hackathon")}</PageHead>
    <Problem text={error} className="mb-4" />{lost && <Notice className="mb-4">{lost} What you see may be out of date.</Notice>}
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <section aria-label="Hackathons" className="grid gap-3"><AddHackathon room={room} reload={load} />
        {room.events.length ? room.events.map(e => <Hackathon key={e.id} room={room} e={e} act={act} />) : <Empty title="No hackathons yet">Paste a link above, and your team can vote on it.</Empty>}</section>
      <div className="grid gap-3">
        <Card aria-label="Room chat"><CardHeader><CardTitle><MessagesSquare aria-hidden />Room chat</CardTitle></CardHeader><Thread room={room} about={null} act={act} empty="Say hello to your team." /></Card>
        {next.length > 0 && <Card aria-label="Coming up"><CardHeader><CardTitle><CalendarDays aria-hidden />Coming up</CardTitle></CardHeader>
          <ul className="grid gap-3">{next.map((d, i) => <li key={i} className="border-l-2 border-amber pl-3"><p className="data text-sm font-semibold">{showRange(d.date, d.end)}</p><p className="text-[0.9375rem] leading-snug wrap-anywhere">{d.what}: <Link to={`/report/${d.event_id}`} className="link-line text-soft">{d.title}</Link></p></li>)}</ul></Card>}
        <People room={room} act={act} /></div>
    </div></>;
}
