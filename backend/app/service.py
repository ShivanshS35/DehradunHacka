"""Checks a link, stores what was found, and records changes and alerts."""
import logging
import time
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import analysis, fetch, mail, socials
from .db import Alert, Change, Event, Member, RoomEvent, Saved, Snapshot, User, now
from .places import place
from .readers import read_link, unstop_id

log = logging.getLogger("hackcheck")
FRESH = timedelta(minutes=10)


def build(url: str, official_url: str = "", known: dict | None = None) -> dict:
    main, inside = read_link(url, known)
    if not main.facts:
        raise fetch.FetchError("We couldn't find event details on that page. Try the link to one specific event.")
    others, note = [inside] if inside else [], ""
    if official_url:
        try:
            others.append(read_link(official_url)[0])
        except fetch.FetchError as e:
            note = f"We couldn't compare the second link. {e}"
    found = analysis.mismatches(main, others)
    elsewhere = [p for o in others if (p := place(o.facts.get("venue")))]
    data = main.dict()
    data |= {"socials": socials.merge(main.socials, *(o.socials for o in others)), "mismatches": found, "compared": [{"where": o.where, "url": o.url} for o in others],
             "compare_note": note, "questions": analysis.questions(main, found, elsewhere),
             "elsewhere": elsewhere,
             "history": analysis.history(main, unstop_id(main.url))}
    return data


def store(db: Session, event: Event, data: dict) -> list[Change]:
    last = db.scalars(select(Snapshot).where(Snapshot.event_id == event.id)
                      .order_by(Snapshot.id.desc()).limit(1)).first()
    changes = []
    if last:
        # Keep facts that this read missed, so a brief glitch can't hide a later change.
        for name, fact in last.data["facts"].items():
            if name in analysis.WATCHED and name not in data["facts"]:
                data["facts"][name] = fact
        changes = [Change(event_id=event.id, **c) for c in analysis.changed(last.data, data)]
        if analysis.same(last.data, data):
            last.last_seen = now()
        elif changes:
            db.add(Snapshot(event_id=event.id, data=data))
        else:
            last.data, last.last_seen = data, now()
    else:
        db.add(Snapshot(event_id=event.id, data=data))
    if changes:
        db.add_all(changes)
        db.flush()
        watching = set(db.scalars(select(Saved.user_id).where(Saved.event_id == event.id)))
        watching |= set(db.scalars(select(Member.user_id).join(RoomEvent, RoomEvent.room_id == Member.room_id).where(RoomEvent.event_id == event.id)))
        for user_id in watching:
            db.add_all(Alert(user_id=user_id, change_id=c.id) for c in changes)
    db.commit()
    if changes:
        notify(db, event, data["title"], changes)
    return changes


def notify(db: Session, event: Event, title: str, changes: list[Change]) -> None:
    if not mail.enabled():
        return
    people = db.scalars(select(User.email).join(Saved, Saved.user_id == User.id)
                        .where(Saved.event_id == event.id, User.verified)).all()
    lines = "\n".join(f"- {c.label}: {c.old} -> {c.new}" for c in changes)
    for email in people:
        mail.send(email, f"Changed: {title}",
                  f"{title} has changed since you saved it.\n\n{lines}\n\n"
                  f"See the report: {mail.link(f'/report/{event.id}')}\n")


def check(db: Session, url: str, official_url: str = "") -> Event:
    url = fetch.clean_url(url)
    official_url = fetch.clean_url(official_url) if official_url.strip() else ""
    where = (Event.url == url, Event.official_url == official_url)
    event = db.scalars(select(Event).where(*where)).first()
    last = None
    if event:
        last = event.snapshots[-1] if event.snapshots else None
        if last and now() - last.last_seen < FRESH:
            return event
    data = build(url, official_url, last.data if last else None)
    if not event:
        event = Event(url=url, official_url=official_url)
        db.add(event)
        try:
            db.commit()
        except IntegrityError:      # someone else pasted the same link at the same moment
            db.rollback()
            event = db.scalars(select(Event).where(*where)).one()
    store(db, event, data)
    db.refresh(event)
    return event


def recheck_saved(db: Session, seconds: float = float("inf")) -> dict:
    """Re-read every event someone has saved or added to a room, longest-unchecked first.

    Runs on a timer, from a scheduler, or with python -m app.recheck. When time runs out, the
    rest are left for the next run.
    """
    done = {"checked": 0, "changed": 0, "failed": 0, "left": 0}
    stop = time.monotonic() + seconds
    waiting = db.scalars(select(Event.id).join(Snapshot).where(Event.id.in_(select(Saved.event_id).union(select(RoomEvent.event_id))))
                         .group_by(Event.id).order_by(func.max(Snapshot.last_seen))).all()
    for n, event_id in enumerate(waiting):
        if time.monotonic() > stop:
            done["left"] = len(waiting) - n
            break
        event = db.get(Event, event_id)
        if analysis.is_over(event.snapshots[-1].data):
            continue
        try:
            changes = store(db, event, build(event.url, event.official_url, event.snapshots[-1].data))
            done["checked"] += 1
            done["changed"] += bool(changes)
        except fetch.FetchError:
            done["failed"] += 1
        except Exception:
            db.rollback()
            done["failed"] += 1
            log.exception("re-check failed for event %s", event_id)
    return done
