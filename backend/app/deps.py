"""What every part of the API needs: the database, who is asking, and how often."""
import hashlib
import time
from datetime import datetime

from fastapi import Cookie, Depends, HTTPException, Request
from sqlalchemy import text
from sqlalchemy.orm import Session

from . import auth
from .config import settings
from .db import SessionLocal, User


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


def stamp(d: datetime) -> str:
    return d.isoformat(timespec="seconds") + "Z"
