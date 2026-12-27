import logging
import smtplib
from email.message import EmailMessage

from .config import settings

log = logging.getLogger("hackcheck")


def enabled() -> bool:
    return bool(settings.smtp_host and settings.mail_from)


def link(path: str) -> str:
    return settings.site_url.rstrip("/") + path


def send(to: str, subject: str, body: str) -> bool:
    if not enabled():
        return False
    msg = EmailMessage()
    msg["From"], msg["To"] = settings.mail_from, to
    msg["Subject"] = " ".join(subject.split())[:150]
    msg.set_content(body)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as s:
            s.starttls()
            if settings.smtp_user:
                s.login(settings.smtp_user, settings.smtp_password)
            s.send_message(msg)
        return True
    except (OSError, smtplib.SMTPException):
        log.exception("could not send email")
        return False
