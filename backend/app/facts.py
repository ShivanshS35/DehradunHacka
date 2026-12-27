"""The shape every reader produces: a fact, and where it came from."""
import re
from dataclasses import asdict, dataclass, field
from datetime import datetime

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


@dataclass
class Fact:
    value: str          # what people read
    key: str            # normalised, for comparing two sources
    url: str            # where it was found
    where: str          # e.g. "Unstop listing"
    quote: str = ""     # the words it was taken from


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
    reader: str = "rules"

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
