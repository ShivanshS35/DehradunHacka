import { Check, UsersRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api";
import type { RoomRow } from "@/lib/rooms";
import { Problem } from "../notice";
import { Button } from "../ui/button";

/** Sends a report to one of your team's rooms. */
export function AddToRoom({ event }: { event: number }) {
  const [open, setOpen] = useState(false);
  const [rooms, setRooms] = useState<RoomRow[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null), opener = useRef<HTMLButtonElement>(null);
  const load = () => api<RoomRow[]>("/rooms").then(setRooms, e => setError(e.message));
  useEffect(() => {
    if (!open) return;
    setError(""); load();
    const press = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); opener.current?.focus(); } };
    addEventListener("pointerdown", press); addEventListener("keydown", key);
    return () => { removeEventListener("pointerdown", press); removeEventListener("keydown", key); };
  }, [open]);
  async function add(id: number) {
    setBusy(true); setError("");
    try { await api(`/rooms/${id}/events`, "POST", { event_id: event }); await load(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  return <div ref={box} className="z-10 sm:relative"><Button ref={opener} variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}><UsersRound aria-hidden />Add to room</Button>
    {open && <div className="absolute top-full left-0 mt-2 grid w-72 gap-1 max-sm:right-0 max-sm:w-auto rounded-control border border-border-strong bg-card p-2 shadow-xl">
      <Problem text={error} />
      {rooms?.map(r => { const there = r.event_ids.includes(event); return there
        ? <Link key={r.id} to={`/rooms/${r.id}`} className="flex min-h-11 items-center justify-between gap-3 rounded-md px-3 text-[0.9375rem] font-medium hover:bg-raised"><span className="min-w-0 truncate">{r.name}</span><span className="inline-flex shrink-0 items-center gap-1 text-sm text-verified"><Check className="size-4" aria-hidden />Added</span></Link>
        : <button key={r.id} type="button" disabled={busy} onClick={() => add(r.id)} className="min-h-11 truncate rounded-md px-3 text-left text-[0.9375rem] font-medium hover:bg-raised disabled:opacity-60">{r.name}</button>; })}
      {!rooms && !error && <p className="px-3 py-2 text-[0.9375rem] text-soft">Loading…</p>}
      <Link to="/rooms" className="flex min-h-11 items-center rounded-md px-3 text-[0.9375rem] text-soft hover:bg-raised">{rooms?.length ? "Your rooms" : "Create a room first"}</Link>
    </div>}</div>;
}
