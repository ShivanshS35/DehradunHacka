import base64
import hashlib
import hmac
import os
import secrets
from datetime import timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .db import Token, User, now

N, R, P = 2**15, 8, 1
LIFETIME = {"session": timedelta(days=30), "verify": timedelta(days=2), "reset": timedelta(hours=1)}


def _scrypt(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=N, r=R, p=P, maxmem=2**26)


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    return base64.b64encode(salt).decode() + "$" + base64.b64encode(_scrypt(password, salt)).decode()


_DUMMY = hash_password(secrets.token_hex())


def password_ok(user: User | None, password: str) -> bool:
    # Always do the same work, so timing doesn't reveal which emails have accounts.
    salt, digest = (user.password if user else _DUMMY).split("$")
    ok = hmac.compare_digest(_scrypt(password, base64.b64decode(salt)), base64.b64decode(digest))
    return ok and user is not None


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def issue(db: Session, user: User, purpose: str) -> str:
    token = secrets.token_urlsafe(32)
    db.execute(delete(Token).where(Token.expires_at < now()))
    if purpose != "session":
        db.execute(delete(Token).where(Token.user_id == user.id, Token.purpose == purpose))
    db.add(Token(user_id=user.id, purpose=purpose, digest=_digest(token), expires_at=now() + LIFETIME[purpose]))
    db.commit()
    return token


def find(db: Session, token: str | None, purpose: str) -> User | None:
    if not token:
        return None
    return db.scalars(select(User).join(Token, Token.user_id == User.id).where(
        Token.digest == _digest(token), Token.purpose == purpose, Token.expires_at > now())).first()


def revoke(db: Session, token: str) -> None:
    db.execute(delete(Token).where(Token.digest == _digest(token)))
    db.commit()


def revoke_all(db: Session, user: User) -> None:
    db.execute(delete(Token).where(Token.user_id == user.id))
    db.commit()
