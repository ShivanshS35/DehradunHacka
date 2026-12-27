"""Turn a page into facts. Unstop has structured public data; other sites are read by rules."""
import json
import re
from datetime import datetime, timedelta
from urllib.parse import urljoin, urlsplit
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup
from dateutil import parser as dates

from . import ai, fetch
from .facts import Fact, Reading, Round, money, show_date, show_range, show_team, squash

DATE = (r"(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?,?\s+\d{4}"
        r"|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}"
        r"|\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})")
AMOUNT = r"(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d+)?)\s*(lakhs?|crores?|k\b)?"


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


def html_text(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "noscript", "template"]):
        tag.decompose()
    lines = (squash(line) for line in soup.get_text("\n").splitlines())
    return "\n".join(line for line in lines if line)


# ---------- rules for plain text ----------

_CASH = r"(?:(?:₹|Rs\.?|INR)\s*([\d,]+)|([\d,]+)\s*(?:INR|rupees)\b)(?:\s*/-)?"
_PER = r"(?:\s*(?:only\s*)?(?:/|per)\s*((?:shortlisted\s+|selected\s+|qualified\s+)?(?:team|person|participant|member|head|student|individual))\b)?"
# Words between a fee and an amount that mean the amount is about something else.
_GAP = r"(?:(?!prize|pool|worth|\bwin|refund|mentor|\bfree\b|\bnone\b|\bnil\b|[.!?]\s)[^₹]){0,%d}?"
_FEE_THEN_CASH = re.compile(r"\bfees?\b" + _GAP % 45 + _CASH + _PER, re.I)
_CASH_THEN_FEE = re.compile(_CASH + _PER + (_GAP % 40).replace("[^₹]", r"[^₹\n]") + r"\bfees?\b", re.I)
_PAY_CASH = re.compile(r"\bpay(?:ing|ment)?\b(?:\s+(?:a|an|the|of|only|details|\())*\s*\(?" + _CASH + _PER, re.I)
_NO_FEE = re.compile(
    r"\b(?:no\s+(?:registration|entry|participation)\s+(?:fees?|charges?)"
    r"|free\s+(?:registration|entry|to\s+(?:enter|register|participate))"
    r"|(?:registration|entry|participation)(?:\s+fees?)?\s*(?:is|:|-)?\s*(?:completely\s+|absolutely\s+)?(?:free|nil|none)\b"
    r"|fees?\s*:\s*(?:₹\s*0\b|none\b|nil\b|free\b)|registration\s+costs\?\s*nada\b)", re.I)


def fee_fact(text: str, url: str, where: str) -> Fact | None:
    """Every fee the text mentions, or a clear statement that there is none."""
    fees: dict[str, tuple[str, str]] = {}
    hits = [m for rule in (_FEE_THEN_CASH, _CASH_THEN_FEE, _PAY_CASH) for m in rule.finditer(text)]
    for m in sorted(hits, key=lambda m: m.start()):
        cash = int((m[1] or m[2]).replace(",", "") or 0)
        if not 0 < cash <= 100_000:
            continue
        per = squash(m[3] or "").lower()
        each = "p" if per and "team" not in per else ""
        if f"{cash}{each}" in fees or (not per and any(k.rstrip("p") == str(cash) for k in fees)):
            continue
        quote = squash(text[max(0, m.start() - 40):m.end() + 40])[:200]
        fees[f"{cash}{each}"] = (money(cash) + (f" per {per}" if per else ""), quote)
    if fees:
        shown = list(fees.values())[:3]
        return Fact(" or ".join(v for v, _ in shown), ",".join(fees), url, where, shown[-1][1])
    if m := _NO_FEE.search(text):
        return Fact("Free", "0", url, where, squash(text[max(0, m.start() - 30):m.end() + 30])[:160])
    return None


def text_facts(text: str, url: str, where: str) -> dict[str, Fact]:
    found: dict[str, Fact] = {}

    def add(name, value, key, m):
        if name not in found:
            start, end = max(0, m.start() - 30), min(len(text), m.end() + 30)
            found[name] = Fact(value, key, url, where, squash(text[start:end])[:160])

    m = re.search(r"(?:registrations?\s+(?:deadline|closes?|ends?)|last\s+date(?:\s+(?:to|for|of)\s+\w+)?"
                  r"|(?:apply|register)\s+(?:by|before)|registration\s+deadline)[^\d\n]{0,25}\n?[^\d\n]{0,15}(" + DATE + ")", text, re.I)
    if m and (d := parse_date(m[1])):
        add("deadline", show_date(d), d.date().isoformat(), m)

    m = re.search(r"(?:team\s+size|teams?\s+of|teams?\s+(?:can|must|should)\s+have|participants?\s+per\s+team)\s*[:\-–]?\s*\n?"
                  r"\s*(?:of\s+)?(\d{1,2})\s*(?:-|–|—|to)\s*(\d{1,2})", text, re.I) \
        or re.search(r"\b(\d{1,2})\s*(?:-|–|—|to)\s*(\d{1,2})\s+(?:members|students|people|participants)(?:\s+(?:per|in\s+a|each)\s+team)?\b", text, re.I)
    def solo(m):
        return re.search(r"\b(?:solo|individual(?:ly|s)?)\b", text[max(0, m.start() - 60):m.end() + 60], re.I)

    if m and 1 <= int(m[1]) <= int(m[2]) <= 20:
        # "Teams of 2-4" beside a note about solo entry leaves the smallest size unclear.
        add("team", show_team(int(m[1]), int(m[2])), f"{'?' if solo(m) else int(m[1])}-{int(m[2])}", m)
    if "team" not in found and (m := re.search(r"teams?\s+of\s+(?:up\s+to|maximum|max\.?)\s+(\d{1,2})", text, re.I)):
        add("team", f"Up to {m[1]}", f"?-{int(m[1])}", m)

    if fee := fee_fact(text, url, where):
        found["fee"] = fee

    m = re.search(r"^(?:event\s+)?(?:venue|location)\s*(?::|-|–)?\s*\n?\s*([^\n]{3,80})$", text, re.I | re.M)
    if m:
        add("venue", squash(m[1]), squash(m[1]).lower(), m)

    m = re.search(r"(?:prizes?\s+(?:pool|money|worth)|prizes\s+(?:of|up\s+to))[^\n₹]{0,30}\n?[^\n₹]{0,10}" + AMOUNT, text, re.I) \
        or re.search(AMOUNT + r"\s*\+?\s*(?:in\s+)?(?:cash\s+)?prizes?", text, re.I)
    if m and amount(m) > 0:
        add("prize", money(amount(m)), str(int(amount(m))), m)

    m = re.search(r"(?:hackathon|event|finale?)\s+(?:dates?|starts?|begins?)[^\d\n]{0,20}\n?\s*(" + DATE + r")(?:\s*(?:-|–|to|until)\s*(" + DATE + "))?", text, re.I)
    if m and (a := parse_date(m[1])):
        b = parse_date(m[2]) or a
        add("dates", show_range(a, b), f"{a.date()}/{b.date()}", m)

    m = re.search(r"[^\n.]{0,80}\b(?:travel|accommodation|lodging|stay)\b[^\n.]{0,60}\b(?:not\s+)?(?:covered|provided|reimburse\w*|included|borne|arranged|free)\b[^\n.]{0,60}", text, re.I)
    if m:
        add("travel", squash(m[0])[:140], squash(m[0]).lower()[:140], m)
    return found


# ---------- Unstop ----------

def unstop_id(url: str) -> str | None:
    parts = urlsplit(url)
    if parts.hostname not in ("unstop.com", "www.unstop.com"):
        return None
    m = re.search(r"-(\d{4,})/?$", parts.path) or re.fullmatch(r"/(?:competition|hackathon)s?/(\d{4,})/?", parts.path)
    return m[1] if m else None


def unstop_json(path: str) -> dict:
    page = fetch.read("https://unstop.com/api/public/" + path)
    try:
        data = json.loads(page.text)["data"]
    except (ValueError, KeyError, TypeError):
        raise fetch.FetchError("Unstop didn't return the event details. Please try again.")
    return data


def read_unstop(event_id: str) -> tuple[Reading, Reading | None]:
    """Returns what the listing's form says and, separately, what its description says."""
    data = unstop_json(f"competition/{event_id}")
    c = data.get("competition", data)
    if not isinstance(c, dict) or not c.get("title"):
        raise fetch.FetchError("We couldn't find that event on Unstop.")
    url, where = c.get("seo_url") or f"https://unstop.com/competitions/{event_id}", "Unstop listing"
    org = c.get("organisation") or {}
    out = Reading(squash(c["title"]), squash(org.get("name") or ""), url, where,
                  organiser_id=str(c.get("organization_id") or org.get("id") or ""), reader="unstop")

    def add(name, value, key, quote=""):
        out.facts[name] = Fact(value, key, url, where, quote)

    regn = c.get("regnRequirements") or {}
    if d := parse_date(regn.get("end_regn_dt")):
        add("deadline", show_date(d), d.date().isoformat(), "Registration closes")
    low, high = int(regn.get("min_team_size") or 0), int(regn.get("max_team_size") or 0)
    if low and high:
        add("team", show_team(low, high), f"{low}-{high}", "Team size")
    details = html_text(c.get("details") or "")
    charges = [int(float(p["amount"])) for p in c.get("payment_services") or [] if float(p.get("amount") or 0) > 0]
    if charges:
        add("fee", " or ".join(map(money, charges[:3])), ",".join(map(str, charges)), "Registration fee")
    else:
        add("fee", "Free to register", "0", "Unstop shows no registration fee")
    place = c.get("address_with_country_logo") or {}
    region = {"online": "Online", "offline": "In person", "hybrid": "Hybrid"}.get(c.get("region") or "", "")
    city = squash(place.get("city") or place.get("state") or "")
    if region:
        value = region if region == "Online" or not city else f"{city} ({region.lower()})"
        add("venue", value, value.lower(), squash(", ".join(x for x in (place.get("address"), city) if x))[:160])
    prizes = [float(p.get("cash") or 0) for p in c.get("prizes") or [] if p.get("currencyCode", "INR") == "INR"]
    prize_text = squash(str(c.get("overall_prizes") or ""))
    if sum(prizes):
        add("prize", money(sum(prizes)), str(int(sum(prizes))), prize_text[:160] or "Total of the listed prizes")
    elif prize_text:
        text = prize_text[:120].rstrip(" ,;:")
        add("prize", money(float(text)) if text.isdigit() else text, text.lower(), "Prizes")
    who = [f.get("name") for f in c.get("filters") or [] if f.get("type") == "eligible" and f.get("name")]
    if who:
        add("eligibility", ", ".join(who[:4]).replace("All", "Open to all"), ",".join(sorted(who)).lower())

    notes = []
    for r in c.get("rounds") or []:
        info = r.get("details") or {}
        info = (info[0] if info else {}) if isinstance(info, list) else info
        notes.append(html_text(str(info.get("display_text") or "")))
        if info.get("title"):
            out.rounds.append(Round(squash(info["title"])[:120], info.get("start_date"), info.get("end_date")))
    last = out.rounds[-1] if out.rounds else None
    a, b = (parse_date(last.start), parse_date(last.end)) if last else (parse_date(c.get("start_date")), parse_date(c.get("end_date")))
    if a or b:
        a, b = a or b, b or a
        add("dates", show_range(a, b), f"{a.date()}/{b.date()}", last.title if last else "Event dates")

    out.links = [h for h in re.findall(r'href="(https?://[^"]+)"', c.get("details") or "")
                 if "unstop.com" not in h][:10]
    described = text_facts(details, url, "Unstop description")
    # Later fees are often mentioned only inside a round's own notes.
    if fee := fee_fact(details + "\n" + "\n".join(notes), url, "Unstop description"):
        described["fee"] = fee
    if "travel" in described:
        out.facts["travel"] = described.pop("travel")
    inside = Reading(out.title, out.organiser, url, "Unstop description", described) if described else None
    return out, inside


# ---------- Devfolio ----------

def read_devfolio(page: fetch.Page) -> tuple[Reading, Reading | None] | None:
    """Devfolio event pages carry their details as data inside the page."""
    if not (urlsplit(page.url).hostname or "").endswith(".devfolio.co"):
        return None
    tag = BeautifulSoup(page.text, "html.parser").find("script", id="__NEXT_DATA__")
    try:
        h = json.loads(tag.string)["props"]["pageProps"]["hackathon"]
        title = squash(h["name"])
    except (AttributeError, KeyError, TypeError, ValueError):
        return None
    where = "Devfolio page"
    out = Reading(title, "", page.url, where, reader="devfolio")
    try:
        zone = ZoneInfo(h.get("timezone") or "Asia/Kolkata")
    except (KeyError, ValueError, OSError):
        zone = ZoneInfo("Asia/Kolkata")

    def local(text):
        d = parse_date(text)
        return d.astimezone(zone) if d and d.tzinfo else d

    def add(name, value, key, quote=""):
        out.facts[name] = Fact(value, key, page.url, where, quote)

    if d := local((h.get("settings") or {}).get("reg_ends_at")):
        add("deadline", show_date(d), d.date().isoformat(), "Applications close")
    if h.get("team_max"):
        low, high = int(h.get("team_min") or 1), int(h["team_max"])
        add("team", show_team(low, high), f"{low}-{high}", "Team size")
    if h.get("is_online"):
        add("venue", "Online", "online")
    elif place := squash(h.get("city") or h.get("location") or ""):
        add("venue", f"{place[:80]} (in person)", f"{place[:80]} (in person)".lower(), squash(h.get("location") or "")[:160])
    a, b = local(h.get("starts_at")), local(h.get("ends_at"))
    if a or b:
        a, b = a or b, b or a
        add("dates", show_range(a, b), f"{a.date()}/{b.date()}", "Runs from")
        out.rounds.append(Round("Hackathon", a.isoformat(), b.isoformat()))
    text = html_text(page.text)
    if re.search(r"registration\s+costs\?\s*nada\b", text, re.I):
        add("fee", "Free", "0", "Registration costs? Nada.")
    for name, fact in text_facts(text, page.url, where).items():
        out.facts.setdefault(name, fact)
    described = text_facts(html_text(str(h.get("desc") or "")), page.url, "Devfolio description")
    return out, Reading(title, "", page.url, "Devfolio description", described) if described else None


# ---------- any other site ----------

def _json_ld(soup: BeautifulSoup) -> dict:
    for tag in soup.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(tag.string or "")
        except ValueError:
            continue
        queue = data if isinstance(data, list) else [data]
        for item in list(queue):
            if isinstance(item, dict) and isinstance(item.get("@graph"), list):
                queue += item["@graph"]
        for item in queue:
            kind = item.get("@type") if isinstance(item, dict) else None
            if kind and any("Event" in str(k) or k == "Hackathon" for k in (kind if isinstance(kind, list) else [kind])):
                return item
    return {}


def read_html(page: fetch.Page) -> Reading:
    soup = BeautifulSoup(page.text, "html.parser")
    ld = _json_ld(soup)
    host = (urlsplit(page.url).hostname or "").removeprefix("www.")
    meta = soup.find("meta", property="og:title")
    title = ld.get("name") or (meta or {}).get("content") or (soup.title.string if soup.title else "") or host
    org = ld.get("organizer") or {}
    org = org[0] if isinstance(org, list) and org else org
    text = html_text(page.text)
    out = Reading(squash(str(title))[:200], squash(str(org.get("name", "")))[:200] if isinstance(org, dict) else "", page.url, host)
    out.facts = (ai.extract(text, page.url, host) or {}) if ai.available() else {}
    if out.facts:
        out.reader = "ai"
    a, b = parse_date(str(ld.get("startDate") or "")), parse_date(str(ld.get("endDate") or ""))
    if a or b:
        a, b = a or b, b or a
        out.facts.setdefault("dates", Fact(show_range(a, b), f"{a.date()}/{b.date()}", page.url, host, "Event data on the page"))
        out.rounds.append(Round("Event", a.isoformat(), b.isoformat()))
    if "Online" in str(ld.get("eventAttendanceMode", "")):
        out.facts.setdefault("venue", Fact("Online", "online", page.url, host, "Event data on the page"))
    elif isinstance(ld.get("location"), dict):
        address = ld["location"].get("address")
        city = address.get("addressLocality") if isinstance(address, dict) else address
        if place := squash(", ".join(str(x) for x in (ld["location"].get("name"), city) if x)):
            out.facts.setdefault("venue", Fact(place[:120], place.lower()[:120], page.url, host, "Event data on the page"))
    for name, fact in text_facts(text, page.url, host).items():
        out.facts.setdefault(name, fact)
    if not out.rounds and "dates" in out.facts:
        start, end = out.facts["dates"].key.split("/") if "/" in out.facts["dates"].key else (None, None)
        if start:
            out.rounds.append(Round("Event", start, end))
    out.links = list(dict.fromkeys(urljoin(page.url, a["href"]) for a in soup.find_all("a", href=True)
                                   if a["href"].startswith("http") and host not in a["href"]))[:20]
    return out


def read_link(url: str) -> tuple[Reading, Reading | None]:
    url = fetch.clean_url(url)
    if event_id := unstop_id(url):
        return read_unstop(event_id)
    if re.match(r"https?://(www\.)?unstop\.com/(o|p)/", url):
        raise fetch.FetchError("That's a short Unstop link. Open it, then paste the full address from your browser.")
    page = fetch.read(url)
    if event_id := unstop_id(page.url):
        return read_unstop(event_id)
    if found := read_devfolio(page):
        return found
    reading = read_html(page)
    if len(reading.facts) < 2 and len(html_text(page.text)) < 1500:
        try:
            reading = read_html(fetch.render(page.url))
        except fetch.FetchError:
            if not reading.facts:
                raise
    return reading, None


def is_attendance(r: Round) -> bool:
    """A round you must turn up for, as opposed to a weeks-long submission window."""
    a, b = parse_date(r.start), parse_date(r.end)
    return bool(a and b and timedelta(0) <= b - a <= timedelta(days=4))
