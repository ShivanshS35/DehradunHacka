import base64
import hashlib
import hmac
import logging
import re
import threading
import time
from contextlib import asynccontextmanager
from datetime import date, datetime
from typing import Literal

from fastapi import BackgroundTasks, Cookie, Depends, FastAPI, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import delete, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import ai, analysis, auth, fetch, mail, service
from .config import settings
from .db import Alert, Change, Event, Exam, RateLimit, Saved, SessionLocal, Snapshot, User, create_tables
from .places import place, places
from .readers import WholeFest

log = logging.getLogger("hackcheck")
COOKIE = "hackcheck_session"


def _timer(stop: threading.Event):
    while not stop.wait(settings.recheck_hours * 3600):
        try:
            with SessionLocal() as db:
                log.info("re-check: %s", service.recheck_saved(db))
        except Exception:
            log.exception("re-check stopped early")


@asynccontextmanager
async def lifespan(_):
    create_tables()
    stop = threading.Event()
    if settings.recheck_hours > 0:
        threading.Thread(target=_timer, args=(stop,), daemon=True).start()
    yield
    stop.set()


app = FastAPI(title="HackCheck", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def same_site_only(request: Request, call_next):
    # Browsers can't add this header from another site without permission, which we never give.
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get("x-hackcheck") != "1":
        return Response('{"detail":"Bad request"}', 403, media_type="application/json")
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


def get_db():
    with SessionLocal() as db:
        yield db


def maybe_user(hackcheck_session: str | None = Cookie(None), db: Session = Depends(get_db)) -> User | None:
    return auth.find(db, hackcheck_session, "session")


def need_user(user: User | None = Depends(maybe_user)) -> User:
    if not user:
        raise HTTPException(401, "Please sign in first.")
    return user


def limit(db: Session, key: str, most: int, seconds: int):
    """Allow `most` tries per window. One statement, so copies of the app can't race each other."""
    t = int(time.time())
    count = db.execute(text("""
        INSERT INTO rate_limits (key, count, resets_at) VALUES (:key, 1, :resets)
        ON CONFLICT (key) DO UPDATE SET
            count = CASE WHEN rate_limits.resets_at <= :now THEN 1 ELSE rate_limits.count + 1 END,
            resets_at = CASE WHEN rate_limits.resets_at <= :now THEN :resets ELSE rate_limits.resets_at END
        RETURNING count"""), {"key": hashlib.sha256(key.encode()).hexdigest(), "now": t, "resets": t + seconds}).scalar_one()
    db.commit()
    if count > most:
        raise HTTPException(429, "That's a lot of tries. Please wait a few minutes.")


def ip(request: Request) -> str:
    if settings.trust_proxy and (forwarded := request.headers.get("x-forwarded-for")):
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "?"


# ---------- checking links ----------

class CheckIn(BaseModel):
    url: str = Field(min_length=4, max_length=1200)
    official_url: str = Field("", max_length=1200)


def stamp(d: datetime) -> str:
    return d.isoformat(timespec="seconds") + "Z"


def report(db: Session, event: Event, user: User | None) -> dict:
    last = event.snapshots[-1]
    out = {"id": event.id, "link": event.url, "official_url": event.official_url, **last.data,
           "checked_at": stamp(last.last_seen), "first_seen": stamp(event.snapshots[0].first_seen),
           "changes": [{"label": c.label, "field": c.field, "old": c.old, "new": c.new, "at": stamp(c.at)}
                       for c in db.scalars(select(Change).where(Change.event_id == event.id)
                                           .order_by(Change.id.desc()).limit(20))],
           "saved": False, "clashes": None}
    out["places"] = places(place(last.data["facts"].get("venue")), out.pop("elsewhere", []))
    out.pop("links", None)
    out.pop("seen", None)
    if user:
        out["saved"] = db.scalars(select(Saved.id).where(
            Saved.user_id == user.id, Saved.event_id == event.id)).first() is not None
        exams = db.scalars(select(Exam).where(Exam.user_id == user.id)).all()
        out["clashes"] = analysis.clashes(last.data, exams, [
            (e.id, e.snapshots[-1].data) for e in saved_events(db, user) if e.id != event.id and e.url != event.url])
        out["exam_count"] = len(exams)
    return out


def saved_events(db: Session, user: User) -> list[Event]:
    return [e for e in db.scalars(select(Event).join(Saved, Saved.event_id == Event.id)
                                  .where(Saved.user_id == user.id).order_by(Saved.id.desc())) if e.snapshots]


def need_event(event_id: int, db: Session = Depends(get_db)) -> Event:
    event = db.get(Event, event_id)
    if not event or not event.snapshots:
        raise HTTPException(404, "We couldn't find that report.")
    return event


@app.post("/api/check")
def check(body: CheckIn, request: Request, user=Depends(maybe_user), db: Session = Depends(get_db)):
    limit(db, f"check:{ip(request)}", 20, 600)
    try:
        return report(db, service.check(db, body.url, body.official_url), user)
    except WholeFest as e:
        return {"fest": {"title": e.title, "events": e.events}}
    except fetch.FetchError as e:
        raise HTTPException(422, str(e))


@app.get("/api/events/{event_id}")
def get_event(event: Event = Depends(need_event), user=Depends(maybe_user), db: Session = Depends(get_db)):
    return report(db, event, user)


# ---------- accounts ----------

class Credentials(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=8, max_length=200)

    @field_validator("email")
    @classmethod
    def tidy(cls, v: str) -> str:
        v = v.strip().lower()
        if not re.fullmatch(r"[^@\s\x00-\x1f<>,;\"]+@[^@\s\x00-\x1f<>,;\"]+\.[^@\s\x00-\x1f<>,;\"]{2,}", v):
            raise ValueError("Please enter a valid email address.")
        return v


class EmailOnly(BaseModel):
    email: str = Field(max_length=254)


class TokenIn(BaseModel):
    token: str = Field(max_length=200)


class ResetIn(TokenIn):
    password: str = Field(min_length=8, max_length=200)


def me(db: Session, user: User) -> dict:
    unread = db.scalar(select(func.count()).select_from(Alert).where(Alert.user_id == user.id, ~Alert.read))
    return {"email": user.email, "verified": user.verified, "unread": unread, "email_alerts": mail.enabled(), "picture_ai": ai.available()}


def start_session(response: Response, db: Session, user: User) -> dict:
    response.set_cookie(COOKIE, auth.issue(db, user, "session"), max_age=30 * 86400, httponly=True,
                        samesite="lax", secure=settings.secure_cookies, path="/")
    return me(db, user)


def send_verify(db: Session, user: User, background: BackgroundTasks):
    if mail.enabled():
        url = mail.link("/verify#" + auth.issue(db, user, "verify"))
        background.add_task(mail.send, user.email, "Confirm your email for HackCheck",
                            f"Open this link to get change alerts by email:\n{url}\n\n"
                            "If you didn't sign up, you can ignore this.")


@app.post("/api/signup")
def signup(body: Credentials, request: Request, response: Response, background: BackgroundTasks, db: Session = Depends(get_db)):
    limit(db, f"signup:{ip(request)}", 10, 3600)
    user = User(email=body.email, password=auth.hash_password(body.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        raise HTTPException(409, "There's already an account with that email. Try signing in.")
    send_verify(db, user, background)
    return start_session(response, db, user)


@app.post("/api/login")
def login(body: Credentials, request: Request, response: Response, db: Session = Depends(get_db)):
    limit(db, f"login:{ip(request)}", 30, 600)
    limit(db, f"login:{body.email}", 10, 600)
    user = db.scalars(select(User).where(User.email == body.email)).first()
    if not auth.password_ok(user, body.password):
        raise HTTPException(401, "That email and password don't match.")
    return start_session(response, db, user)


@app.post("/api/logout")
def logout(response: Response, hackcheck_session: str | None = Cookie(None), db: Session = Depends(get_db)):
    if hackcheck_session:
        auth.revoke(db, hackcheck_session)
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@app.get("/api/me")
def get_me(user=Depends(maybe_user), db: Session = Depends(get_db)):
    return me(db, user) if user else None


@app.delete("/api/me")
def delete_me(body: Credentials, response: Response, user: User = Depends(need_user), db: Session = Depends(get_db)):
    limit(db, f"login:{user.email}", 10, 600)
    if body.email != user.email or not auth.password_ok(user, body.password):
        raise HTTPException(401, "That password isn't right.")
    db.delete(user)
    db.commit()
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@app.post("/api/verify")
def verify(body: TokenIn, db: Session = Depends(get_db)):
    user = auth.find(db, body.token, "verify")
    if not user:
        raise HTTPException(400, "That link has expired or was already used.")
    user.verified = True
    db.commit()
    auth.revoke(db, body.token)
    return {"ok": True}


@app.post("/api/verify/send")
def verify_again(background: BackgroundTasks, user: User = Depends(need_user), db: Session = Depends(get_db)):
    limit(db, f"verify:{user.id}", 3, 3600)
    if not user.verified:
        send_verify(db, user, background)
    return {"ok": True}


@app.post("/api/forgot")
def forgot(body: EmailOnly, request: Request, background: BackgroundTasks, db: Session = Depends(get_db)):
    limit(db, f"forgot:{ip(request)}", 5, 3600)
    if not mail.enabled():
        raise HTTPException(503, "Password reset by email isn't set up on this site yet.")
    user = db.scalars(select(User).where(User.email == body.email.strip().lower())).first()
    if user:
        url = mail.link("/reset#" + auth.issue(db, user, "reset"))
        background.add_task(mail.send, user.email, "Reset your HackCheck password",
                            f"Choose a new password here (works for one hour):\n{url}\n\n"
                            "If you didn't ask for this, you can ignore it.")
    return {"ok": True}


@app.post("/api/reset")
def reset(body: ResetIn, response: Response, db: Session = Depends(get_db)):
    user = auth.find(db, body.token, "reset")
    if not user:
        raise HTTPException(400, "That link has expired or was already used.")
    user.password, user.verified = auth.hash_password(body.password), True
    db.commit()
    auth.revoke_all(db, user)
    return start_session(response, db, user)


# ---------- saved events, exams, alerts ----------

@app.get("/api/saved")
def list_saved(user: User = Depends(need_user), db: Session = Depends(get_db)):
    events = saved_events(db, user)
    exams = db.scalars(select(Exam).where(Exam.user_id == user.id)).all()
    data = [(e.id, e.snapshots[-1].data) for e in events]
    return [{"id": e.id, "title": d["title"], "organiser": d["organiser"],
             "facts": {k: d["facts"][k]["value"] for k in ("deadline", "dates", "venue", "fee") if k in d["facts"]},
             "deadline": d["facts"].get("deadline", {}).get("key"),
             "days": [[a.isoformat(), b.isoformat()] for _, a, b in analysis.windows(d)],
             "mismatches": len(d["mismatches"]),
             "clashes": len(analysis.clashes(d, exams, [x for x in data if x[0] != e.id])),
             "changes": db.scalar(select(func.count()).select_from(Change).where(Change.event_id == e.id)),
             "checked_at": stamp(e.snapshots[-1].last_seen)} for e, (_, d) in zip(events, data)]


@app.put("/api/saved/{event_id}")
def save(event: Event = Depends(need_event), user: User = Depends(need_user), db: Session = Depends(get_db)):
    if db.scalar(select(func.count()).select_from(Saved).where(Saved.user_id == user.id)) >= 100:
        raise HTTPException(400, "You can save up to 100 events.")
    db.add(Saved(user_id=user.id, event_id=event.id))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
    return {"saved": True}


@app.delete("/api/saved/{event_id}")
def unsave(event_id: int, user: User = Depends(need_user), db: Session = Depends(get_db)):
    db.execute(delete(Saved).where(Saved.user_id == user.id, Saved.event_id == event_id))
    db.commit()
    return {"saved": False}


class ExamIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    start: date
    end: date | None = None

    @model_validator(mode="after")
    def order(self):
        self.title = "".join(c for c in self.title if c.isprintable()).strip()
        self.end = self.end or self.start
        if not self.title:
            raise ValueError("Please name the exam.")
        if self.end < self.start:
            raise ValueError("The end date is before the start date.")
        return self


def show_exam(e: Exam) -> dict:
    return {"id": e.id, "title": e.title, "start": e.start.isoformat(), "end": e.end.isoformat()}


@app.get("/api/exams")
def list_exams(user: User = Depends(need_user), db: Session = Depends(get_db)):
    return [show_exam(e) for e in db.scalars(select(Exam).where(Exam.user_id == user.id).order_by(Exam.start))]


@app.post("/api/exams")
def add_exam(body: ExamIn, user: User = Depends(need_user), db: Session = Depends(get_db)):
    if db.scalar(select(func.count()).select_from(Exam).where(Exam.user_id == user.id)) >= 200:
        raise HTTPException(400, "You can add up to 200 exams.")
    exam = Exam(user_id=user.id, title=body.title, start=body.start, end=body.end)
    db.add(exam)
    db.commit()
    return show_exam(exam)


class ExamsIn(BaseModel):
    exams: list[ExamIn] = Field(min_length=1, max_length=100)


class PicturesIn(BaseModel):
    pictures: list[str] = Field(min_length=1, max_length=4)
    agreed: Literal[True]       # the person was asked, this time, whether to send these to Google

    @field_validator("pictures")
    @classmethod
    def jpegs(cls, v: list[str]) -> list[str]:
        if sum(map(len, v)) > 4_000_000:
            raise ValueError("That picture is too big to send.")
        for p in v:
            try:
                head = base64.b64decode(p, validate=True)[:3]
            except ValueError:
                head = b""
            if head != b"\xff\xd8\xff":
                raise ValueError("That isn't a picture we can send.")
        return v


@app.post("/api/exams/read-picture")
def read_picture(body: PicturesIn, user: User = Depends(need_user), db: Session = Depends(get_db)):
    """Passes a timetable picture to Gemini. Nothing is stored here: the person confirms the exams first."""
    limit(db, f"picture:{user.id}", 10, 3600)
    limit(db, "picture:everyone", 300, 86400)
    found = ai.read_timetable(body.pictures, date.today())
    if found is None:
        raise HTTPException(503, "Google's AI couldn't read it just now.")
    return {"exams": found}


@app.post("/api/exams/import")
def add_exams(body: ExamsIn, user: User = Depends(need_user), db: Session = Depends(get_db)):
    """Adds the exams someone confirmed after reading a file. All or nothing; repeats are skipped."""
    have = {(e.title.lower(), e.start, e.end) for e in db.scalars(select(Exam).where(Exam.user_id == user.id))}
    before = len(have)
    new = []
    for e in body.exams:
        if (key := (e.title.lower(), e.start, e.end)) not in have:
            have.add(key)
            new.append(Exam(user_id=user.id, title=e.title, start=e.start, end=e.end))
    if before + len(new) > 200:
        raise HTTPException(400, "You can add up to 200 exams.")
    db.add_all(new)
    db.commit()
    return {"added": len(new), "skipped": len(body.exams) - len(new)}


@app.delete("/api/exams/{exam_id}")
def remove_exam(exam_id: int, user: User = Depends(need_user), db: Session = Depends(get_db)):
    db.execute(delete(Exam).where(Exam.user_id == user.id, Exam.id == exam_id))
    db.commit()
    return {"ok": True}


@app.get("/api/alerts")
def list_alerts(user: User = Depends(need_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Alert).where(Alert.user_id == user.id).order_by(Alert.id.desc()).limit(50)).all()
    names = {i: db.scalars(select(Snapshot.data).where(Snapshot.event_id == i).order_by(Snapshot.id.desc()).limit(1)).first()["title"]
             for i in {a.change.event_id for a in rows}}
    return [{"id": a.id, "read": a.read, "event_id": a.change.event_id, "title": names[a.change.event_id],
             "label": a.change.label, "old": a.change.old, "new": a.change.new, "at": stamp(a.change.at)} for a in rows]


@app.post("/api/alerts/read")
def read_alerts(user: User = Depends(need_user), db: Session = Depends(get_db)):
    for a in db.scalars(select(Alert).where(Alert.user_id == user.id, ~Alert.read)):
        a.read = True
    db.commit()
    return {"ok": True}


@app.get("/api/cron/recheck")
def cron_recheck(request: Request, db: Session = Depends(get_db)):
    """Called once a day by the host's scheduler, which sends CRON_SECRET."""
    sent = request.headers.get("authorization", "")
    if not settings.cron_secret or not hmac.compare_digest(sent.encode(), f"Bearer {settings.cron_secret}".encode()):
        raise HTTPException(401, "Not allowed.")
    db.execute(delete(RateLimit).where(RateLimit.resets_at < int(time.time())))
    db.commit()
    done = service.recheck_saved(db, seconds=180)
    log.info("re-check: %s", done)
    return done


@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    db.execute(select(1))
    return {"ok": True}
