"""Everything worked out from the facts: mismatches, questions, clashes, changes, history."""
import json
import re
from datetime import UTC, date, datetime, timedelta
from urllib.parse import quote

from . import fetch
from .facts import LABELS, WATCHED, Reading, show_moment
from .places import place
from .readers import is_attendance, parse_date, unstop_json

COMPARED = ("deadline", "team", "fee", "venue", "dates")


def _covered(fee: str, listed: list[str]) -> bool:
    """Is this fee one of the listed ones, allowing for "per person" against a whole team's total?"""
    each = int(fee.rstrip("p"))
    for other in listed:
        total = int(other.rstrip("p"))
        if each == total or (fee.endswith("p") and total % each == 0 and total // each <= 10) \
                or (other.endswith("p") and each % total == 0 and each // total <= 10):
            return True
    return False


def _agree(field: str, a: str, b: str) -> bool:
    if a == b or not a or not b:
        return True
    if field == "team":
        (al, ah), (bl, bh) = a.split("-"), b.split("-")
        return ah == bh and ("?" in (al, bl) or al == bl)
    if field == "fee" and "?" in (a, b):
        return "0" not in (a, b)
    if field == "fee":
        return a != "0" and b != "0" and all(_covered(x, a.split(",")) for x in b.split(","))
    if field == "dates":
        (a1, a2), (b1, b2) = a.split("/"), b.split("/")
        # Text often gives one day only; that agrees with any range containing it.
        return (b1 == b2 and a1 <= b1 <= a2) or (a1 == a2 and b1 <= a1 <= b2)
    if field == "venue":
        words = [set(x.replace("(", " ").replace(")", " ").replace(",", " ").split()) for x in (a, b)]
        # Only call it a mismatch when one side says online-only and the other names a place.
        return ("online" in words[0]) == ("online" in words[1]) or "hybrid" in words[0] | words[1]
    return False


def mismatches(main: Reading, others: list[Reading]) -> list[dict]:
    out = []
    for other in others:
        for name in COMPARED:
            a, b = main.facts.get(name), other.facts.get(name)
            if a and b and not _agree(name, a.key, b.key):
                out.append({"field": name, "label": LABELS[name],
                            "a": {"where": a.where, "value": a.value, "url": a.url, "quote": a.quote},
                            "b": {"where": b.where, "value": b.value, "url": b.url, "quote": b.quote}})
    return out + closes_early(main)


def closes_early(main: Reading) -> list[dict]:
    """The first round ending before registration does: people could sign up too late to take part."""
    deadline = main.facts.get("deadline")
    if main.reader != "unstop" or not deadline or len(main.timeline) < 2 or main.timeline[0]["title"] != "Registration":
        return []
    closes, first = parse_date(main.timeline[0]["end"]), main.timeline[1]
    end = parse_date(first["end"])
    if end and (end.hour, end.minute) == (0, 0):
        end += timedelta(days=1)        # listings write midnight for "that day"
    if not closes or not end or closes - end < timedelta(hours=1) or re.search(r"regist", first["title"], re.I):
        return []
    side = {"url": main.url, "quote": ""}
    return [{"field": "deadline", "label": "First round closes early", "early": first["title"],
             "a": {"where": "Registration closes", "value": show_moment(closes), **side},
             "b": {"where": f"{first['title'][:60]} closes", "value": show_moment(parse_date(first["end"])), **side}}]


ASK = {
    "deadline": "When does registration close?",
    "team": "How many people can be in a team?",
    "fee": "Is there any registration or entry fee?",
    "venue": "Is the event online or in person, and where is it held?",
    "dates": "On which dates do we need to attend?",
    "prize": "What are the prizes?",
    "eligibility": "Who is allowed to take part?",
    "travel": "Is travel or stay covered for finalists?",
}


def questions(main: Reading, found: list[dict], elsewhere: list[dict] = []) -> dict:
    missing = [n for n in LABELS if n not in main.facts]
    if "travel" in missing and main.facts.get("venue") and main.facts["venue"].key == "online":
        missing.remove("travel")
    asks = [ASK[n] for n in missing]
    if (spot := place(main.facts.get("venue"))) and not spot["exact"] and not any(p["exact"] for p in elsewhere):
        asks.append(f"The venue is only given as {spot['name']}. Where exactly is it?" if spot["name"] else "Where exactly is the venue?")
    early = [m for m in found if m.get("early")]
    found = [m for m in found if not m.get("early")]
    asks += [f"{m['early']} closes on {m['b']['value']}, but registration stays open until {m['a']['value']}. "
             "If we register after the first date, can we still take part?" for m in early]
    asks += ["Registration is free, but the page says a later round is paid. How much is it, and when do we pay?"
             if m["field"] == "fee" and m["b"]["value"].startswith("A later round") else
             (f"Registration looks free, but the page also mentions {m['b']['value']}. " if m["a"]["value"].startswith("Free")
              else f"One place says the fee is {m['a']['value']}, another says {m['b']['value']}. ") +
             "What will we have to pay in total, and when?" if m["field"] == "fee" else
             f"The {m['label'].lower()} is {m['a']['value']} in one place and {m['b']['value']} in another. "
             "Which one is correct?" for m in found]
    message = ""
    if asks:
        lines = "\n".join(f"{i}. {q}" for i, q in enumerate(asks, 1))
        message = (f"Hi! I'd like to take part in {main.title}. Before I register, could you please confirm:\n"
                   f"{lines}\nThank you!")
    return {"missing": [LABELS[n] for n in missing], "message": message}


def history(main: Reading, event_id: str | None) -> dict:
    """Past events by the same organiser. Only Unstop offers a public list we can check."""
    if main.reader != "unstop" or not main.organiser_id:
        return {"status": "unavailable", "events": [],
                "note": "We can only look up past events for organisers on Unstop so far."}
    source = f"https://unstop.com/api/public/opportunity/search-result?opportunity=all&per_page=50&searchTerm={quote(main.organiser)}"
    try:
        rows = unstop_json(source.split("/api/public/")[1]).get("data") or []
    except (fetch.FetchError, AttributeError):
        return {"status": "failed", "events": [], "note": "We couldn't load the organiser's past events just now."}
    today = datetime.now(UTC)
    events, seen = [], set()
    for r in rows:
        end = parse_date(r.get("end_date"))
        if (str(r.get("organization_id")) != main.organiser_id or str(r.get("id")) == event_id
                or not end or not end.tzinfo or end > today or r["id"] in seen):
            continue
        seen.add(r["id"])
        events.append({"title": str(r.get("title", ""))[:150], "ended": end.date().isoformat(),
                       "url": r.get("seo_url") if str(r.get("seo_url", "")).startswith("https://")
                       else "https://unstop.com/" + str(r.get("public_url", "")),
                       "entries": int(r.get("registerCount") or 0)})
    events.sort(key=lambda e: e["ended"], reverse=True)
    return {"status": "ok", "events": events[:8], "found": len(events),
            "note": "From Unstop's public search, so older or renamed events may be missing. "
                    "Unstop's public data doesn't say whether winners were announced."}


def changed(old: dict, new: dict) -> list[dict]:
    """Differences worth an alert. A fact we merely failed to read this time is not a change."""
    out = []
    for name in WATCHED:
        a, b = old["facts"].get(name), new["facts"].get(name)
        if not a or not b:
            continue
        # A deadline can move by hours on the same day.
        moved = name == "deadline" and "," in a["value"] and "," in b["value"] and a["value"] != b["value"]
        # "₹500" read later as "₹500 per person" is a closer reading, not a new fee.
        closer = name == "fee" and " per " not in a["value"] and a["key"] == b["key"].replace("p", "")
        if (a["key"] != b["key"] and not closer) or moved:
            out.append({"field": name, "label": LABELS[name], "old": a["value"], "new": b["value"]})
    return out


def is_over(data: dict) -> bool:
    """True once the last day has passed, so there is nothing left to watch."""
    dates = data["facts"].get("dates")
    last = max([r["end"][:10] for r in data.get("rounds", []) if r.get("end")]
               + ([dates["key"].split("/")[1]] if dates else []), default="")
    return bool(last) and last < (datetime.now(UTC).date() - timedelta(days=1)).isoformat()


def windows(data: dict) -> list[tuple[str, date, date]]:
    """The days a student has to be present."""
    from .facts import Round
    out = []
    for r in data.get("rounds", []):
        r = Round(**r)
        if is_attendance(r):
            out.append((r.title, parse_date(r.start).date(), parse_date(r.end).date()))
    return out


def clashes(data: dict, exams: list, saved: list[tuple[int, dict]]) -> list[dict]:
    out = []
    mine = windows(data)
    for title, a, b in mine:
        for exam in exams:
            if a <= exam.end and exam.start <= b:
                out.append({"kind": "exam", "round": title, "with": exam.title,
                            "start": max(a, exam.start).isoformat(), "end": min(b, exam.end).isoformat()})
        for event_id, other in saved:
            for other_title, c, d in windows(other):
                if a <= d and c <= b:
                    out.append({"kind": "event", "round": title, "with": f"{other['title']} ({other_title})",
                                "event_id": event_id, "start": max(a, c).isoformat(), "end": min(b, d).isoformat()})
    deadline = data["facts"].get("deadline")
    if deadline:
        day = date.fromisoformat(deadline["key"])
        out += [{"kind": "deadline", "round": "Registration deadline", "with": e.title,
                 "start": day.isoformat(), "end": day.isoformat()} for e in exams if e.start <= day <= e.end]
    return out


def same(a: dict, b: dict) -> bool:
    return json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)
