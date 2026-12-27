"""Team rooms: a private list of hackathons that a few friends vote on and talk about.

Everything goes through `need_member`, so someone outside a room can't tell whether it exists.
Emails and exam names never leave this file: a team sees display names, and busy or free.
"""
import secrets
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import analysis, fetch, service
from .db import Event, Exam, Member, Message, Room, RoomEvent, User, Vote
from .deps import get_db, ip, limit, need_user, stamp
from .readers import WholeFest

router = APIRouter(prefix="/api")
MOST_ROOMS, MOST_MEMBERS, MOST_EVENTS, KEPT_MESSAGES = 10, 10, 20, 300


def _line(v: str) -> str:
    """One line of visible characters, so a name can't hide or fake anything."""
    return " ".join("".join(c if c.isprintable() else " " for c in v).split())


class NameIn(BaseModel):
    display_name: str = Field(max_length=30)

    @field_validator("display_name")
    @classmethod
    def tidy_name(cls, v: str) -> str:
        if not (v := _line(v)):
            raise ValueError("Please add the name your team will see.")
        return v


class RoomIn(NameIn):
    name: str = Field(max_length=60)

    @field_validator("name")
    @classmethod
    def tidy_room(cls, v: str) -> str:
        if not (v := _line(v)):
            raise ValueError("Please name the room.")
        return v


class ShareIn(BaseModel):
    share_busy: bool


class AddIn(BaseModel):
    url: str = Field("", max_length=1200)
    event_id: int | None = None


class VoteIn(BaseModel):
    choice: Literal["in", "maybe", "cant"] | None


class MessageIn(BaseModel):
    text: str = Field(max_length=500)
    about: int | None = None

    @field_validator("text")
    @classmethod
    def tidy(cls, v: str) -> str:
        v = "\n".join(line for line in ("".join(c for c in row if c.isprintable()).rstrip() for row in v.strip().splitlines()))
        if not v.strip():
            raise ValueError("Write something first.")
        return v


class ReadIn(BaseModel):
    to: int


def need_member(room_id: int, user: User = Depends(need_user), db: Session = Depends(get_db)) -> Member:
    me = db.scalars(select(Member).where(Member.room_id == room_id, Member.user_id == user.id)).first()
    if not me:
        raise HTTPException(404, "We couldn't find that room.")
    return me


def need_owner(me: Member = Depends(need_member)) -> Member:
    if not me.owner:
        raise HTTPException(403, "Only the person who runs the room can do that.")
    return me


def need_event(item_id: int, me: Member = Depends(need_member), db: Session = Depends(get_db)) -> RoomEvent:
    item = db.get(RoomEvent, item_id)
    if not item or item.room_id != me.room_id:
        raise HTTPException(404, "That hackathon isn't in this room any more.")
    return item


def _count(db: Session, model, *where) -> int:
    return db.scalar(select(func.count()).select_from(model).where(*where))


def _new_code() -> str:
    return secrets.token_urlsafe(12)


def _enter(db: Session, room_id: int, user: User, name: str, owner: bool = False) -> None:
    if _count(db, Member, Member.user_id == user.id) >= MOST_ROOMS:
        raise HTTPException(400, f"You can be in up to {MOST_ROOMS} rooms.")
    people = db.scalars(select(Member.name).where(Member.room_id == room_id)).all()
    if len(people) >= MOST_MEMBERS:
        raise HTTPException(400, f"This room is full. Rooms hold up to {MOST_MEMBERS} people.")
    if name.casefold() in (p.casefold() for p in people):
        raise HTTPException(409, "Someone in this room already uses that name. Try another.")
    latest = db.scalar(select(func.max(Message.id)).where(Message.room_id == room_id)) or 0
    db.add(Member(room_id=room_id, user_id=user.id, name=name, owner=owner, read_to=latest))
    db.commit()


@router.get("/rooms")
def list_rooms(user: User = Depends(need_user), db: Session = Depends(get_db)):
    rows = db.execute(select(Room, Member).join(Member, Member.room_id == Room.id).where(Member.user_id == user.id).order_by(Room.id.desc())).all()
    return [{"id": r.id, "name": r.name, "members": _count(db, Member, Member.room_id == r.id),
             "events": _count(db, RoomEvent, RoomEvent.room_id == r.id),
             "event_ids": db.scalars(select(RoomEvent.event_id).where(RoomEvent.room_id == r.id)).all(),
             "unread": _count(db, Message, Message.room_id == r.id, Message.id > m.read_to, Message.member_id != m.id)} for r, m in rows]


@router.post("/rooms")
def create_room(body: RoomIn, user: User = Depends(need_user), db: Session = Depends(get_db)):
    limit(db, f"room:{user.id}", 20, 3600)
    room = Room(name=body.name, code=_new_code())
    db.add(room)
    db.flush()
    _enter(db, room.id, user, body.display_name, owner=True)
    return {"id": room.id}


def _invited(db: Session, code: str, user: User) -> Room:
    limit(db, f"join:{user.id}", 40, 600)
    # Locked while someone joins, so two people can't both take the last place.
    room = db.scalars(select(Room).where(Room.code == code).with_for_update()).first()
    if not room:
        raise HTTPException(404, "That invite link doesn't work any more. Ask for a new one.")
    return room


@router.get("/join/{code}")
def look_at_invite(code: str, user: User = Depends(need_user), db: Session = Depends(get_db)):
    room = _invited(db, code, user)
    return {"id": room.id, "name": room.name, "members": _count(db, Member, Member.room_id == room.id),
            "joined": _count(db, Member, Member.room_id == room.id, Member.user_id == user.id) > 0}


@router.post("/join/{code}")
def join(code: str, body: NameIn, user: User = Depends(need_user), db: Session = Depends(get_db)):
    room = _invited(db, code, user)
    if not _count(db, Member, Member.room_id == room.id, Member.user_id == user.id):
        try:
            _enter(db, room.id, user, body.display_name)
        except IntegrityError:      # pressed twice
            db.rollback()
    return {"id": room.id}


def _availability(db: Session, people: list[Member], items: list[tuple[RoomEvent, dict]]) -> dict[int, dict[int, str]]:
    """For each hackathon, who is free on the days you'd attend. Only for people who chose to share it."""
    sharing = [p for p in people if p.share_busy]
    exams: dict[int, list[Exam]] = {p.user_id: [] for p in sharing}
    for e in db.scalars(select(Exam).where(Exam.user_id.in_(exams))) if exams else []:
        exams[e.user_id].append(e)
    out = {}
    for item, data in items:
        days = analysis.windows(data)
        out[item.id] = {p.id: "no exams" if not exams[p.user_id] else
                        "busy" if any(a <= e.end and e.start <= b for _, a, b in days for e in exams[p.user_id]) else "free"
                        for p in sharing} if days else {}
    return out


@router.get("/rooms/{room_id}")
def get_room(me: Member = Depends(need_member), db: Session = Depends(get_db)):
    room = db.get(Room, me.room_id)
    people = db.scalars(select(Member).where(Member.room_id == room.id).order_by(Member.id)).all()
    items = [(i, i_event.snapshots[-1]) for i, i_event in db.execute(
        select(RoomEvent, Event).join(Event, Event.id == RoomEvent.event_id).where(RoomEvent.room_id == room.id).order_by(RoomEvent.id.desc())) if i_event.snapshots]
    votes: dict[int, dict[int, str]] = {}
    for v in db.scalars(select(Vote).join(RoomEvent, RoomEvent.id == Vote.room_event_id).where(RoomEvent.room_id == room.id)):
        votes.setdefault(v.room_event_id, {})[v.member_id] = v.choice
    around = _availability(db, people, [(i, s.data) for i, s in items])
    messages = db.scalars(select(Message).where(Message.room_id == room.id).order_by(Message.id)).all()

    def show(i: RoomEvent, data: dict, checked) -> dict:
        fee = next((m for m in data["mismatches"] if m["field"] == "fee"), None)
        return {"id": i.id, "event_id": i.event_id, "title": data["title"], "organiser": data["organiser"], "added_by": i.added_by,
                "facts": {k: data["facts"][k]["value"] for k in ("deadline", "dates", "venue", "fee", "team") if k in data["facts"]},
                "deadline": data["facts"].get("deadline", {}).get("key"),
                "days": [[t, a.isoformat(), b.isoformat()] for t, a, b in analysis.windows(data)],
                "mismatches": len(data["mismatches"]),
                "extra_cost": bool(fee and fee["a"]["value"].startswith("Free") and not fee["b"]["value"].startswith("Free")),
                "votes": votes.get(i.id, {}), "around": around[i.id], "checked_at": stamp(checked)}

    return {"id": room.id, "name": room.name, "code": room.code, "me": me.id, "owner": me.owner, "share_busy": me.share_busy,
            "members": [{"id": p.id, "name": p.name, "owner": p.owner, "share_busy": p.share_busy} for p in people],
            "events": [show(i, s.data, s.last_seen) for i, s in items],
            "messages": [{"id": m.id, "by": m.member_id, "about": m.room_event_id, "text": m.text, "at": stamp(m.at)} for m in messages]}


@router.delete("/rooms/{room_id}")
def delete_room(me: Member = Depends(need_owner), db: Session = Depends(get_db)):
    db.execute(delete(Room).where(Room.id == me.room_id))
    db.commit()
    return {"ok": True}


@router.post("/rooms/{room_id}/code")
def replace_link(me: Member = Depends(need_owner), db: Session = Depends(get_db)):
    room = db.get(Room, me.room_id)
    room.code = _new_code()
    db.commit()
    return {"code": room.code}


@router.put("/rooms/{room_id}/me")
def share_busy(body: ShareIn, me: Member = Depends(need_member), db: Session = Depends(get_db)):
    me.share_busy = body.share_busy
    db.commit()
    return {"ok": True}


@router.put("/rooms/{room_id}/read")
def mark_read(body: ReadIn, me: Member = Depends(need_member), db: Session = Depends(get_db)):
    latest = db.scalar(select(func.max(Message.id)).where(Message.room_id == me.room_id)) or 0
    me.read_to = max(me.read_to, min(body.to, latest))
    db.commit()
    return {"ok": True}


def _depart(db: Session, member: Member) -> None:
    """Takes someone out. The room goes to whoever has been there longest, or away with its last person."""
    room_id, was_owner = member.room_id, member.owner
    db.execute(delete(Member).where(Member.id == member.id))
    heir = db.scalar(select(func.min(Member.id)).where(Member.room_id == room_id))
    if heir is None:
        db.execute(delete(Room).where(Room.id == room_id))
    elif was_owner:
        db.execute(update(Member).where(Member.id == heir).values(owner=True))


def hand_over(db: Session, user: User) -> None:
    """Before an account is deleted, so no room is left with nobody in charge."""
    for member in db.scalars(select(Member).where(Member.user_id == user.id)).all():
        _depart(db, member)


@router.delete("/rooms/{room_id}/members/{member_id}")
def remove_member(member_id: int, me: Member = Depends(need_member), db: Session = Depends(get_db)):
    if member_id != me.id and not me.owner:
        raise HTTPException(403, "Only the person who runs the room can remove someone.")
    member = db.get(Member, member_id)
    if not member or member.room_id != me.room_id:
        raise HTTPException(404, "They aren't in this room any more.")
    if member_id != me.id:      # they still have the old link
        db.get(Room, me.room_id).code = _new_code()
    _depart(db, member)
    db.commit()
    return {"ok": True}


@router.post("/rooms/{room_id}/events")
def add_event(body: AddIn, request: Request, me: Member = Depends(need_member), db: Session = Depends(get_db)):
    if _count(db, RoomEvent, RoomEvent.room_id == me.room_id) >= MOST_EVENTS:
        raise HTTPException(400, f"A room holds up to {MOST_EVENTS} hackathons. Remove one first.")
    if body.event_id is not None:
        event = db.get(Event, body.event_id)
        if not event or not event.snapshots:
            raise HTTPException(404, "We couldn't find that report.")
    else:
        if not body.url.strip():
            raise HTTPException(422, "Paste a link first.")
        limit(db, f"check:{ip(request)}", 20, 600)
        try:
            event = service.check(db, body.url)
        except WholeFest as e:
            return {"fest": {"title": e.title, "events": e.events}}
        except fetch.FetchError as e:
            raise HTTPException(422, str(e))
    if _count(db, RoomEvent, RoomEvent.room_id == me.room_id, RoomEvent.event_id == event.id):
        raise HTTPException(409, "That hackathon is already in this room.")
    db.add(RoomEvent(room_id=me.room_id, event_id=event.id, added_by=me.id))
    try:
        db.commit()
    except IntegrityError:      # two people added it at once
        db.rollback()
    return {"ok": True}


@router.delete("/rooms/{room_id}/events/{item_id}")
def remove_event(item: RoomEvent = Depends(need_event), me: Member = Depends(need_member), db: Session = Depends(get_db)):
    if item.added_by != me.id and not me.owner:
        raise HTTPException(403, "Only the person who added it, or who runs the room, can remove it.")
    db.execute(delete(RoomEvent).where(RoomEvent.id == item.id))
    db.commit()
    return {"ok": True}


@router.put("/rooms/{room_id}/events/{item_id}/vote")
def vote(body: VoteIn, item: RoomEvent = Depends(need_event), me: Member = Depends(need_member), db: Session = Depends(get_db)):
    mine = (Vote.room_event_id == item.id, Vote.member_id == me.id)
    had = db.scalars(select(Vote).where(*mine)).first()
    if body.choice is None:
        db.execute(delete(Vote).where(*mine))
    elif had:
        had.choice = body.choice
    else:
        db.add(Vote(room_event_id=item.id, member_id=me.id, choice=body.choice))
    try:
        db.commit()
    except IntegrityError:      # pressed twice at once
        db.rollback()
        db.execute(update(Vote).where(*mine).values(choice=body.choice))
        db.commit()
    return {"ok": True}


@router.post("/rooms/{room_id}/messages")
def say(body: MessageIn, me: Member = Depends(need_member), db: Session = Depends(get_db)):
    limit(db, f"say:{me.user_id}", 30, 60)
    if body.about is not None:
        need_event(body.about, me, db)
    message = Message(room_id=me.room_id, room_event_id=body.about, member_id=me.id, text=body.text)
    db.add(message)
    db.flush()
    keep = db.scalar(select(Message.id).where(Message.room_id == me.room_id).order_by(Message.id.desc()).offset(KEPT_MESSAGES - 1).limit(1))
    if keep:
        db.execute(delete(Message).where(Message.room_id == me.room_id, Message.id < keep))
    db.commit()
    return {"id": message.id}


@router.delete("/rooms/{room_id}/messages/{message_id}")
def unsay(message_id: int, me: Member = Depends(need_member), db: Session = Depends(get_db)):
    message = db.get(Message, message_id)
    if not message or message.room_id != me.room_id:
        raise HTTPException(404, "That message is already gone.")
    if message.member_id != me.id and not me.owner:
        raise HTTPException(403, "You can only delete your own messages.")
    db.execute(delete(Message).where(Message.id == message.id))
    db.commit()
    return {"ok": True}
