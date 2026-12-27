"""The shape every reader produces: a fact, and where it came from."""
import re
from dataclasses import asdict, dataclass, field
from datetime import datetime

from dateutil import parser as dates

LABELS = {
    "deadline": "Registration deadline",
    "team": "Team size",
    "fee": "Entry fee",
    "venue": "Venue",
    "dates": "Event dates",
    "prize": "Prizes",
    "eligibility": "Who can enter",
    "travel": "Travel and stay",
}
# Changes to these are worth an alert.
WATCHED = ("deadline", "team", "fee", "venue", "dates", "prize")

DATE = (r"(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?,?\s+\d{4}"
        r"|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}"
        r"|\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})")
AMOUNT = r"(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d+)?)(?:[^\S\n]*(lakhs?|crores?|cr\b|k\b|l\b))?"


def parse_date(text: str | None) -> datetime | None:
    if not text:
        return None
    try:
        if re.match(r"\d{4}-", text):
            return dates.parse(text)
        return dates.parse(text.replace(" of ", " "), dayfirst=True)
    except (ValueError, OverflowError, TypeError):
        return None


def amount(match: re.Match) -> float:
    scale = {"l": 1e5, "c": 1e7, "k": 1e3}.get((match[2] or " ")[0].lower(), 1)
    return float(match[1].replace(",", "") or 0) * scale


@dataclass
class Fact:
    value: str          # what people read
    key: str            # normalised, for comparing two sources
    url: str            # where it was found
    where: str          # e.g. "Unstop listing"
    quote: str = ""     # the words it was taken from
    by: str = ""        # "ai" when a model found it


@dataclass
class Round:
    title: str
    start: str | None
    end: str | None


@dataclass
class Reading:
    title: str
    organiser: str
    url: str
    where: str
    facts: dict[str, Fact] = field(default_factory=dict)
    rounds: list[Round] = field(default_factory=list)
    organiser_id: str = ""
    links: list[str] = field(default_factory=list)
    socials: list[dict] = field(default_factory=list)
    timeline: list[dict] = field(default_factory=list)     # what happens when, for showing
    prizes: list[dict] = field(default_factory=list)       # who gets what
    reader: str = "rules"
    seen: str = ""      # fingerprint of the page text the AI model last read

    def dict(self) -> dict:
        return asdict(self)


def show_date(d: datetime) -> str:
    text = f"{d.day} {d:%b %Y}"
    if (d.hour, d.minute) not in ((0, 0),):
        text += f", {d:%H:%M}"
    return text


def show_range(a: datetime | None, b: datetime | None) -> str:
    if not a or not b or a.date() == b.date():
        d = a or b
        return f"{d.day} {d:%b %Y}" if d else ""
    if (a.year, a.month) == (b.year, b.month):
        return f"{a.day}–{b.day} {b:%b %Y}"
    if a.year == b.year:
        return f"{a.day} {a:%b} – {b.day} {b:%b %Y}"
    return f"{a.day} {a:%b %Y} – {b.day} {b:%b %Y}"


def show_moment(d: datetime) -> str:
    """Midnight is how listings say "that day", so it isn't shown as a time."""
    return f"{d.day} {d:%b %Y}" + (f", {d:%H:%M}" if (d.hour, d.minute) != (0, 0) else "")


def step(title: str, start: datetime | None, end: datetime | None, note: str = "", by: str = "") -> dict:
    """One entry in the timeline. `when` is in the event's own time zone."""
    if start and end and start != end:
        if start.date() == end.date():
            when = f"{show_moment(start)}" + (f"–{end:%H:%M}" if (end.hour, end.minute) != (0, 0) else "")
        else:
            first = show_moment(start)
            if start.year == end.year:
                first = first.replace(f" {start.year}", "", 1)
            when = f"{first} – {show_moment(end)}"
    else:
        when = show_moment(start or end) if start or end else ""
    note = squash(note)
    return {"title": title, "when": when, "start": start.isoformat() if start else None, "end": end.isoformat() if end else None,
            "note": note if len(note) <= 260 else note[:260].rsplit(" ", 1)[0].rstrip(" .,;:-") + "…", "by": by}


def show_team(low: int, high: int) -> str:
    if high == 1:
        return "Solo"
    return f"{low}" if low == high else f"{low}–{high}"


def money(amount: float) -> str:
    """Indian digit grouping: 1250000 -> ₹12,50,000"""
    s = str(int(amount))
    if len(s) > 3:
        s = re.sub(r"(?<=\d)(?=(\d\d)+$)", ",", s[:-3]) + "," + s[-3:]
    return "₹" + s


def squash(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()
