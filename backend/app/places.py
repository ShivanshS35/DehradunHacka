"""Where an event is held: a name worth looking up on a map, or only a city."""
import re

from .facts import Fact, squash

# Said about a place, these don't tell you which building to go to.
_WIDE = set("""bharat|arunachal pradesh|assam|bihar|chhattisgarh|goa|gujarat|haryana|himachal pradesh|jharkhand|karnataka|kerala
|madhya pradesh|maharashtra|manipur|meghalaya|mizoram|nagaland|odisha|orissa|punjab|rajasthan|sikkim|tamil nadu|tamilnadu|telangana|tripura
|uttar pradesh|uttarakhand|west bengal|delhi|new delhi|delhi ncr|ncr|jammu and kashmir|ladakh|puducherry|pondicherry|chandigarh|india|andhra pradesh
|bengaluru|bangalore|mumbai|bombay|gurugram|gurgaon|chennai|kolkata|hyderabad|pune|noida|online|offline|hybrid|in person|venue|campus""".replace("\n", "").split("|"))
_LATER = re.compile(r"\b(?:tba|tbd|to be (?:announced|decided|confirmed|shared|updated)|will be (?:announced|shared|updated|communicated|informed)|coming soon|not (?:decided|announced))\b", re.I)
_BUILDING = re.compile(r"\b(?:universit\w*|colleges?|institut\w*|iit|nit|iiit|iisc|iim|bits|school|academy|vidya\w*|campus|auditorium|hall|cent(?:re|er)|block|building|tower"
                       r"|park|hotel|stadium|labs?|office|hub|complex|bhavan|bhawan|library|road|street|sector|plaza|mall|ground|convention|arena|resort|club)\b|\d", re.I)
# A room on its own can't be found on a map. One of these can.
_NAMED = re.compile(r"\b(?:universit\w*|colleges?|institut\w*|iit|nit|iiit|iisc|iim|bits|school|academy|vidya\w*|hotel|stadium|mall)\b", re.I)
_COMMON = set("university college institute of technology engineering and the school campus centre center hall auditorium block department science sciences at in for".split())


def _plain(text: str) -> str:
    return squash(re.sub(r"[^\w\s]", " ", text.lower().replace("&", " and ")))


def place(fact: Fact | dict | None) -> dict | None:
    """The place in one venue fact. None when it's online or we don't know."""
    if not fact:
        return None
    f = fact if isinstance(fact, dict) else vars(fact)
    if f["key"] == "online":
        return None
    text, city = f["value"], ""
    # Listings give the city and the mode; the full address is in the words it was taken from.
    listed = re.fullmatch(r"(?:(.*?) \()?(in person|hybrid)\)?", text, re.I)
    if listed:
        city = listed[1] or ""
        text = city if f.get("by") == "ai" else f.get("quote") or city
    if _LATER.search(text):
        return {"name": city, "exact": False, "where": f["where"]}
    parts, seen = [], set()
    for part in (squash(p) for p in text.split(",")):
        if part and _plain(part) not in seen:
            seen.add(_plain(part))
            parts.append(part)
    name = ", ".join(parts)
    known = city if f.get("by") != "ai" else ""
    narrow = [p for p in parts if _plain(p) not in _WIDE | {_plain(known)} and not re.fullmatch(r"[\d\s-]*", p)]
    exact = bool(narrow) and (bool(known) or len(narrow) > 1 or bool(_BUILDING.search(narrow[0])))
    return {"name": name if exact else city or name, "exact": exact, "where": f["where"]}


def _alike(a: str, b: str) -> bool:
    """Do two names look like the same place? Sources rarely write one the same way."""
    x, y = (set(_plain(t).split()) - _COMMON - _WIDE for t in (a, b))
    return not x or not y or bool(x & y)


def places(main: dict | None, others: list[dict]) -> list[dict]:
    """The listing's place, then another source's when that one is closer or somewhere else."""
    out = [main] if main else []
    for other in others:
        room = main and main["exact"] and "," not in other["name"] and not _NAMED.search(other["name"])
        if other["exact"] and not room and not any(p["exact"] and _alike(p["name"], other["name"]) for p in out):
            out.append(other)
    return out[:2]
