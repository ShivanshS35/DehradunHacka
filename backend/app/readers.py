"""Turn a page into facts. Unstop has structured public data; other sites are read by rules."""
import hashlib
import json
import re
import textwrap
from datetime import UTC, datetime, timedelta
from urllib.parse import urljoin, urlsplit
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup

from . import ai, fetch, socials
from .facts import AMOUNT, DATE, LABELS, Fact, Reading, Round, amount, money, parse_date, show_date, show_range, show_team, squash, step


def html_text(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "noscript", "template"]):
        tag.decompose()
    lines = (squash(line) for line in soup.get_text("\n").splitlines())
    text = "\n".join(line for line in lines if line)[:400_000]
    # No real word is this long. Left alone, one could keep the patterns below busy for minutes.
    return re.sub(r"\S{200,}", lambda m: m[0][:200], text)


# ---------- rules for plain text ----------

# A site's menu often lists "Venue" with the next menu item right after it.
_MENU = re.compile(r"(?:updates?|schedule|timeline|faqs?|contact(?: us)?|sponsors?|partners?|prizes?|rewards?|rules|register(?: now)?|about(?: us)?"
                   r"|gallery|team|tracks?|themes?|home|organi[sz]ers?|details?|date|time|tba|tbd|to be announced|mode|directions|map|view map)", re.I)
_MONTH = r"((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*)\.?"
_RANGE = re.compile(rf"(?:{_MONTH}\s+(\d{{1,2}})\s*[-–—]\s*(\d{{1,2}})|(\d{{1,2}})\s*[-–—]\s*(\d{{1,2}})\s+{_MONTH}),?\s+(\d{{4}})", re.I)

_CASH = r"(?:(?:₹|Rs\.?|INR)\s*([\d,]+)|([\d,]+)\s*(?:INR|rupees)\b)(?:\s*/-)?(?:\s*\+\s*(?:\d+%\s*)?(?:GST|tax(?:es)?)\b)?"
_PER = r"(?:\s*(?:only\s*)?(?:/|per)\s*((?:shortlisted\s+|selected\s+|qualified\s+)?(?:team|person|participant|member|head|student|individual))\b)?"
# Words between a fee and an amount that mean the amount is about something else.
_GAP = r"(?:(?!prize|pool|worth|\bwin|refund|mentor|\bfree\b|\bnone\b|\bnil\b|[.!?]\s)[^₹]){0,%d}?"
_FEE_THEN_CASH = re.compile(r"\bfees?\b" + _GAP % 45 + _CASH + _PER, re.I)
_CASH_THEN_FEE = re.compile(_CASH + _PER + (_GAP % 40).replace("[^₹]", r"[^₹\n]") + r"\bfees?\b", re.I)
_PAY_CASH = re.compile(r"\bpay(?:ing|ment)?\b(?:\s+(?:a|an|the|of|only|details|\())*\s*:?\s*\(?" + _CASH + _PER, re.I)
_NO_FEE = re.compile(
    r"\b(?:no\s+(?:registration|entry|participation)\s+(?:fees?|charges?)"
    r"|free\s+(?:registration|entry|to\s+(?:enter|register|participate))"
    r"|(?:registration|entry|participation)(?:\s+fees?)?\s*(?:is|:|-)?\s*(?:completely\s+|absolutely\s+)?(?:free|nil|none)\b"
    r"|fees?\s*:\s*(?:₹\s*0\b|none\b|nil\b|free\b)|registration\s+costs\?\s*nada\b)", re.I)


# On an event's own site, "₹400 per person" is a fee even without the word, unless it's one of these.
_CASH_PER = re.compile(_CASH + _PER[:-1] + r"(?!\s*(?:/|per|a|each)\s*(?:night|day)\b)", re.I)
_NOT_FEE = re.compile(r"prize|worth|\bwin|reward|refund|voucher|credit|stipend|accommodation|hostel|\bstay|food|meal|travel|reimburs|merch|t-?shirt", re.I)


def fee_fact(text: str, url: str, where: str, own_site: bool = False) -> Fact | None:
    """Every fee the text mentions, or a clear statement that there is none."""
    fees: dict[str, tuple[str, str]] = {}
    hits = [m for rule in (_FEE_THEN_CASH, _CASH_THEN_FEE, _PAY_CASH) for m in rule.finditer(text)]
    if own_site:
        hits += [m for m in _CASH_PER.finditer(text)
                 if not _NOT_FEE.search(text[max(0, m.start() - 40):m.start()].split("\n")[-1] + text[m.end():m.end() + 25].split("\n")[0])]
    for m in sorted(hits, key=lambda m: m.start()):
        cash = int((m[1] or m[2]).replace(",", "") or 0)
        if not 0 < cash <= 100_000:
            continue
        per = squash(m[3] or "").lower()
        each = "p" if per and "team" not in per else ""
        if f"{cash}{each}" in fees or (not per and any(k.rstrip("p") == str(cash) for k in fees)):
            continue
        quote = squash(text[max(0, m.start() - 40):m.end() + 40])[:200]
        if per and str(cash) in fees and " per " not in fees[str(cash)][0]:
            del fees[str(cash)]         # "₹500 fee", then "₹500 per person": the second says more
        fees[f"{cash}{each}"] = (money(cash) + (f" per {per}" if per else ""), quote)
    if fees:
        shown = list(fees.values())[:3]
        return Fact(" or ".join(v for v, _ in shown), ",".join(fees), url, where, shown[-1][1])
    if m := _NO_FEE.search(text):
        return Fact("Free", "0", url, where, squash(text[max(0, m.start() - 30):m.end() + 30])[:160])
    return None


_RANK = (r"((?:(?:1st|2nd|3rd|4th|5th|first|second|third|fourth|fifth)\s+(?:prize|place|position|rank|runners?[\s-]*up|winner)s?"
         r"|(?:1st|2nd|3rd)(?=\s*[:\-–—)]|\s*$)|(?:overall\s+|grand\s+)?(?:winners?|champions?)(?:\s+team)?(?=\s*[:\-–—(]|\s*$)|runners?[\s-]*up|grand\s+prize|consolation\s+prizes?))")
_RANK_THEN_CASH = re.compile(_RANK + r"[^₹\n\d]{0,25}\n?[^₹\n\d]{0,12}" + AMOUNT, re.I | re.M)
_CASH_THEN_RANK = re.compile(AMOUNT + r"\s*(?:/-)?\s*(?:\(|for\s+(?:the\s+)?|[-–—:]\s*)" + _RANK.replace(r"(?=\s*[:\-–—)]|\s*$)", r"(?=\s*[:\-–—),]|\s*$)"), re.I | re.M)


def prize_rows(text: str) -> list[dict]:
    """Prizes given place by place in plain text. One alone may be a stray mention, so it takes two."""
    rows: dict[str, dict] = {}
    before = [(m, amount(m), m[3]) for m in _CASH_THEN_RANK.finditer(text)]
    taken = [m.span() for m, _, _ in before]
    after = []
    for m in _RANK_THEN_CASH.finditer(text):
        if not any(a < m.end() and m.start() < b for a, b in taken):
            cash = re.search(AMOUNT, m[0], re.I)
            after.append((m, amount(cash), m[1]))
    for m, cash, rank in sorted(before + after, key=lambda x: x[0].start()):
        rank = squash(rank).replace("-", " ")
        key = re.sub(r"\W|prize|place|position|rank|team|s$", "", rank.lower().replace("first", "1st").replace("second", "2nd").replace("third", "3rd"))
        if cash > 0 and key not in rows:
            rank += " prize" if re.fullmatch(r"\d(?:st|nd|rd|th)", rank) else ""
            rows[key] = {"rank": rank[0].upper() + rank[1:], "amount": int(cash), "credit": 0, "detail": "", "by": ""}
    return list(rows.values())[:8] if len(rows) >= 2 else []


_CREDIT = r"(?:credits?|vouchers?|coupons?|goodies|swags?|merch\w*|courses?|subscriptions?|incubation|mentorship|scholarships?|discounts?)"


def not_cash(total: int, detail: str) -> int:
    """How much of a prize is credits or vouchers, going by the organiser's own note beside it."""
    found = 0
    for m in re.finditer(r"([\d,]*\d)\s*(k\b|lakhs?|l\b)?\s*(?:/-\s*)?(?:worth\s+(?:of\s+)?)?((?:[a-z]+\s+){0,2}?)" + _CREDIT + r"\b", detail, re.I):
        if not re.search(r"\bcash\b", m[3], re.I):
            n = int(int(m[1].replace(",", "")) * {"k": 1e3, "l": 1e5}.get((m[2] or " ")[0].lower(), 1))
            found += n if n >= 100 else 0       # "top 10 get vouchers" is not ten rupees
    return found if 0 < found <= total else 0


# "The second round will be paid", with no amount: still a cost worth asking about.
_PAID_LATER = re.compile(
    r"(?:\b(?:offline|final|finale|2nd|second|3rd|third|next|on-?site|round\s*(?:2|3|two|three))\b[^.\n]{0,60}\b(?:will\s+be|is|are)\s+(?:a\s+)?(?:paid|chargeable)\b"
    r"|\b(?:offline|final|2nd|second|on-?site)\s+(?:round|finale?|event)\s*\(?\s*(?:is\s+)?paid\b"
    r"|\b(?:registration|entry|participation|confirmation)\s+(?:fees?|charges?)\s+(?:will|shall|to)\s+be\s+(?:paid|informed|announced|communicated|shared|charged|collected|applicable))", re.I)


def paid_later(text: str, url: str, where: str) -> Fact | None:
    for m in _PAID_LATER.finditer(text):
        around = text[max(0, m.start() - 60):m.end() + 40]
        if not re.search(r"prize|stipend|intern|winner|reward|salary|refund|not\s+(?:be\s+)?paid|un-?paid|no\s+(?:registration|entry)", around, re.I):
            return Fact("A later round is paid, amount not given", "?", url, where, squash(around)[:200])
    return None


def text_facts(text: str, url: str, where: str, own_site: bool = False) -> dict[str, Fact]:
    found: dict[str, Fact] = {}

    def add(name, value, key, m):
        if name not in found:
            start, end = max(0, m.start() - 30), min(len(text), m.end() + 30)
            found[name] = Fact(value, key, url, where, squash(text[start:end])[:160])

    m = re.search(r"(?:(?<!pre)(?<!pre-)(?<!pre )registrations?\s+(?:deadline|closes?\b|ends?\b)|last\s+date(?:\s+(?:to|for|of)\s+\w+)?"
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

    if fee := fee_fact(text, url, where, own_site):
        found["fee"] = fee

    for m in re.finditer(r"^(?:\d+\s*\W\s*)?(?:event\s+)?(?:venue|location)\s*(?::|-|–)?\s*\n?\s*([^\n]{3,80})$", text, re.I | re.M):
        if not _MENU.fullmatch(squash(m[1])):
            add("venue", squash(m[1]), squash(m[1]).lower(), m)

    # The total is the largest amount tied to the word "prize". "₹30,000 prize pool" on one line
    # owns its amount, so an entry fee on the next line isn't mistaken for the prize.
    before = list(re.finditer(AMOUNT + r"[^\S\n]*\+?[^\S\n]*(?:(?:in|worth\s+of|combined|total|cash)[^\S\n]+)*prizes?\b", text, re.I))
    after = re.finditer(r"(?:prizes?\s+(?:pool|money|worth)|prizes\s+(?:(?:&|and)\s+\w+\s*)?(?:worth|of|up\s+to)?)[^\n₹]{0,30}\n?[^\n₹]{0,10}"
                        + AMOUNT + r"(?!\s*(?:/|per\b))", text, re.I)
    owned = [b.span() for b in before]
    after = [m for m in after if not any(a < m.start() < b for a, b in owned)]
    m = max(before + after, key=amount, default=None)
    if m and amount(m) > 0:
        add("prize", money(amount(m)), str(int(amount(m))), m)

    m = re.search(r"(?:hackathon|event|finale?)\s+(?:dates?|starts?|begins?)[^\d\n]{0,20}\n?\s*(" + DATE + r")(?:\s*(?:-|–|to|until)\s*(" + DATE + "))?", text, re.I)
    if m and (a := parse_date(m[1])):
        b = parse_date(m[2]) or a
        for r in _RANGE.finditer(text) if a == b else ():       # "18 February" beside "February 18–19"
            first, last = (r[2], r[3]) if r[1] else (r[4], r[5])
            month = r[1] or r[6]
            if parse_date(f"{first} {month} {r[7]}") == a and (end := parse_date(f"{last} {month} {r[7]}")) and end > a:
                b = end
                break
        add("dates", show_range(a, b), f"{a.date()}/{b.date()}", m)

    m = re.search(r"[^\n.?]{0,80}\b(?:travel|accommodation|lodging|stay)\b[^\n.?]{0,60}\b(?:not\s+)?(?:covered|provided|reimburse\w*|included|borne|arranged|free)\b[^\n.?]{0,200}(?![^\n.]*\?)", text, re.I)
    if m:
        add("travel", textwrap.shorten(squash(m[0]), 140, placeholder="…"), squash(m[0]).lower()[:140], m)
    return found


# ---------- Unstop ----------

class WholeFest(fetch.FetchError):
    """The link is a college fest, which holds many events. Carries them so people can pick one."""
    def __init__(self, title: str, events: list[dict]):
        super().__init__("That link is a whole college fest. Use the link to one event in it.")
        self.title, self.events = title, events


def unstop_id(url: str, fest: bool = False) -> str | None:
    """The number of the event in an Unstop link or, with fest=True, of the college fest."""
    parts = urlsplit(url)
    if parts.hostname not in ("unstop.com", "www.unstop.com") or parts.path.startswith("/college-fests/") != fest:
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


def read_fest(fest_id: str):
    data = unstop_json(f"festival/{fest_id}")
    if not isinstance(data, dict) or not data.get("name"):
        raise fetch.FetchError("We couldn't find that college fest on Unstop.")
    today, events = datetime.now(UTC), []
    for o in data.get("opportunities") or []:
        path = str(o.get("public_url") or "")
        if not o.get("title") or not unstop_id(f"https://unstop.com/{path}"):
            continue
        closes = parse_date(o.get("end_regn_dt"))
        closes = closes if closes and closes.tzinfo else None
        events.append({"title": squash(str(o["title"]))[:150], "url": f"https://unstop.com/{path}",
                       "closes": closes.date().isoformat() if closes else None, "open": not closes or closes > today})
    if not events:
        raise fetch.FetchError("That college fest has no events listed on Unstop yet.")
    # Open ones first, soonest to close at the top; then the ones that closed most recently.
    still = sorted((e for e in events if e["open"]), key=lambda e: e["closes"] or "9999")
    over = sorted((e for e in events if not e["open"]), key=lambda e: e["closes"], reverse=True)
    raise WholeFest(squash(data["name"])[:150], (still + over)[:100])


def _brief(text: str) -> str:
    """A round's note without its links and pointing hands."""
    lines = (squash(re.sub(r"https?://\S+|[\U0001F446-\U0001F449]", " ", line)) for line in text.splitlines())
    return " ".join(line if line[-1] in ".:;,!?" else line + "." for line in lines if line)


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
    for p in c.get("prizes") or []:
        cash, detail = int(float(p.get("cash") or 0)) if p.get("currencyCode", "INR") == "INR" else 0, squash(str(p.get("others") or ""))[:300]
        rank = squash(str(p.get("rank") or "Prize")).strip(" :-")
        rank = {"1": "1st prize", "2": "2nd prize", "3": "3rd prize"}.get(rank, f"{rank}th prize" if rank.isdigit() else rank)
        extra = [n for flag, n in (("certificate", "Certificate"), ("pre_placement_internship", "Internship interview"), ("pre_placement_opportunity", "Job interview")) if p.get(flag)]
        if cash or detail or extra:
            out.prizes.append({"rank": rank[:80], "amount": cash or None, "credit": not_cash(cash, detail),
                               "detail": (detail[:160] or " + ".join(extra)) if detail.lower() != rank.lower() else "", "by": ""})
    if sum(prizes):
        credit = sum(p["credit"] for p in out.prizes)
        split = f" ({money(sum(prizes) - credit)} in cash)" if 0 < credit < sum(prizes) else " (none of it cash)" if credit else ""
        add("prize", money(sum(prizes)) + split, str(int(sum(prizes))), prize_text[:160] or "Total of the listed prizes")
    elif prize_text:
        text = prize_text[:120].rstrip(" ,;:")
        add("prize", money(float(text)) if text.isdigit() else text, text.lower(), "Prizes")
    who = [f.get("name") for f in c.get("filters") or [] if f.get("type") == "eligible" and f.get("name")]
    if who:
        add("eligibility", ", ".join(who[:4]).replace("All", "Open to all"), ",".join(sorted(who)).lower())

    notes, raw = [], [str(c.get("details") or "")]
    for r in c.get("rounds") or []:
        info = r.get("details") or {}
        info = (info[0] if info else {}) if isinstance(info, list) else info
        raw.append(str(info.get("display_text") or ""))
        notes.append(html_text(raw[-1]))
        if info.get("title"):
            out.rounds.append(Round(squash(info["title"])[:120], info.get("start_date"), info.get("end_date")))
            out.timeline.append(step(out.rounds[-1].title, parse_date(info.get("start_date")), parse_date(info.get("end_date")), _brief(notes[-1])))
    opens, closes = parse_date(regn.get("start_regn_dt")), parse_date(regn.get("end_regn_dt"))
    if opens or closes:
        out.timeline.insert(0, step("Registration", opens, closes))
    last = out.rounds[-1] if out.rounds else None
    a, b = (parse_date(last.start), parse_date(last.end)) if last else (parse_date(c.get("start_date")), parse_date(c.get("end_date")))
    if a or b:
        a, b = a or b, b or a
        add("dates", show_range(a, b), f"{a.date()}/{b.date()}", last.title if last else "Event dates")

    out.links = [h for h in re.findall(r'href="(https?://[^"]+)"', c.get("details") or "")
                 if "unstop.com" not in h][:10]
    theirs = [str(s.get("link") or "") for s in org.get("social_links") or [] if isinstance(s, dict)]
    out.socials = socials.merge(socials.find(raw, url, "Unstop description"), socials.find(theirs, url, "Organiser on Unstop"))
    described = text_facts(details, url, "Unstop description")
    # Later fees are often mentioned only inside a round's own notes.
    if fee := fee_fact(details + "\n" + "\n".join(notes), url, "Unstop description"):
        described["fee"] = fee
    elif fee := paid_later(details + "\n" + "\n".join(notes), url, "Unstop description"):
        described["fee"] = fee
    if not any(p["amount"] for p in out.prizes):
        out.prizes = prize_rows(details) or out.prizes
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
    plan = h.get("settings") or {}
    if (opens := local(plan.get("reg_starts_at"))) or plan.get("reg_ends_at"):
        out.timeline.append(step("Applications", opens, local(plan.get("reg_ends_at"))))
    if a:
        out.timeline.append(step("Hackathon", a, b))
    text = html_text(page.text)
    if re.search(r"registration\s+costs\?\s*nada\b", text, re.I):
        add("fee", "Free", "0", "Registration costs? Nada.")
    for name, fact in text_facts(text, page.url, where).items():
        out.facts.setdefault(name, fact)
    out.socials = socials.find([v for v in (h.get("settings") or {}).values() if isinstance(v, str)]
                               + [str(h.get("desc") or "")], page.url, where)
    out.prizes = prize_rows(html_text(str(h.get("desc") or ""))) or prize_rows(text)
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
    for name, fact in text_facts(text, page.url, host, own_site=True).items():
        out.facts.setdefault(name, fact)
    hidden = [tag.string or "" for tag in soup.find_all("script", type="application/ld+json")]
    out.socials = socials.find([*hidden, *(a["href"] for a in soup.find_all("a", href=True)), text], page.url, host,
                               about=f"{out.title}\n{out.organiser} {host}")
    # A listing site's own community sits in its footer: say so, and put the event's links first.
    foot = {a["href"] for f in soup.find_all(["footer", "header", "nav"]) for a in f.find_all("a", href=True)}
    body = [a["href"] for a in soup.find_all("a", href=True) if not a.find_parent(["footer", "header", "nav"])]
    edge = socials.cleaned(foot) - socials.cleaned([*body, text])
    for row in out.socials:
        if row["link"] in edge:
            row["where"] = f"{host}, site menu or footer"
    out.socials = socials.merge([s for s in out.socials if s["link"] not in edge], out.socials)
    out.prizes = prize_rows(text)
    out.links = list(dict.fromkeys(urljoin(page.url, a["href"]) for a in soup.find_all("a", href=True)
                                   if a["href"].startswith("http") and host not in a["href"]))[:20]
    return out


def add_known_dates(out: Reading) -> None:
    """Puts the registration deadline and event days into the timeline, unless a step already covers them."""
    deadline = out.facts.get("deadline")
    for i, s in enumerate(out.timeline):
        # "Registration, 8 Nov" beside a known deadline is the day it opened, not all of it.
        if deadline and s["start"] == s["end"] and (s["start"] or "9")[:10] < deadline.key and re.match(r"(?:registrations?|applications?)\b(?!.*clos)", s["title"], re.I):
            out.timeline[i] = step(s["title"], parse_date(s["start"]), parse_date(deadline.key), s["note"], s["by"])

    def has(day):
        return any(day in ((s["start"] or "")[:10], (s["end"] or "")[:10]) for s in out.timeline)
    if (f := out.facts.get("deadline")) and not has(f.key):
        out.timeline.append(step("Registration closes", None, parse_date(f.key), by=f.by))
    if (f := out.facts.get("dates")) and "/" in f.key and not has(f.key.split("/")[0]):
        out.timeline.append(step("Event days", *map(parse_date, f.key.split("/")), by=f.by))
    out.timeline.sort(key=lambda s: (s["end"] or s["start"] or "9")[:10])


def fill_gaps(out: Reading, text: str, known: dict) -> None:
    """Ask the AI model for what the rules missed. `known` is this page's last report.

    An unchanged page keeps its earlier answers, so different wording from the model can't look
    like the organiser changed something.
    """
    wanted = [name for name in LABELS if name not in out.facts]
    if not ai.available() or len(text) < 100:
        return
    before = {n: Fact(**f) for n, f in known.get("facts", {}).items() if n in wanted and f.get("by") == "ai"}
    text = ai.clean(text)
    seen = hashlib.sha256(" ".join([ai.RULES, *wanted, text]).encode()).hexdigest()
    if known.get("seen") == seen:
        found, out.seen = before, seen
        steps, prizes = ([x for x in known.get(k) or [] if x.get("by") == "ai"] for k in ("timeline", "prizes"))
    else:
        found, steps, prizes = ai.extract(text, out.url, out.where, wanted) or (None, [], [])
        still = {n: f for n, f in before.items() if ai.on_page(f.quote, text)}
        if found is None:
            found = still
        else:
            out.seen = seen
            if "venue" in found and "venue" in still:       # the one watched detail that is free wording
                found["venue"] = still["venue"]
    out.facts |= found
    out.timeline += steps
    out.prizes = out.prizes or prizes


def read_link(url: str, known: dict | None = None) -> tuple[Reading, Reading | None]:
    url = fetch.clean_url(url)
    if event_id := unstop_id(url):
        return read_unstop(event_id)
    if fest_id := unstop_id(url, fest=True):
        read_fest(fest_id)
    if re.match(r"https?://(www\.)?unstop\.com/(o|p|f)/", url):
        raise fetch.FetchError("That's a short Unstop link. Open it, then paste the full address from your browser.")
    page = fetch.read(url)
    if event_id := unstop_id(page.url):
        return read_unstop(event_id)
    if found := read_devfolio(page):
        return found
    reading, failed = read_html(page), None
    if len(reading.facts) < 2 and len(html_text(page.text)) < 1500:
        try:
            page = fetch.render(page.url)
            reading = read_html(page)
        except fetch.FetchError as e:
            failed = e
    fill_gaps(reading, html_text(page.text), known or {})
    if failed and not reading.facts:
        raise failed
    if not reading.rounds and "/" in (dates := reading.facts["dates"].key if "dates" in reading.facts else ""):
        reading.rounds.append(Round("Event", *dates.split("/")))
    add_known_dates(reading)
    return reading, None


def is_attendance(r: Round) -> bool:
    """A round you must turn up for, as opposed to a weeks-long submission window."""
    a, b = parse_date(r.start), parse_date(r.end)
    return bool(a and b and timedelta(0) <= b - a <= timedelta(days=4))
