"""Finds the community and social links an event gives, such as Discord and WhatsApp groups.

Only the event's or organiser's own links are kept. Event sites also link to students' personal
profiles and phone numbers, and reports are public, so those are left out.
"""
import html
import re
from urllib.parse import parse_qs, urlsplit

_HANDLE = r"/(?:@?[\w.-]+)/?"
# name shown, is it a chat to join, hosts, and the shape of a link worth showing
KINDS = [
    ("Discord", True, ("discord.gg",), r"/[\w-]+/?"),
    ("Discord", True, ("discord.com", "discordapp.com"), r"/invite/[\w-]+/?"),
    ("WhatsApp", True, ("chat.whatsapp.com",), r"/(?:invite/)?[\w-]{15,}/?"),
    ("WhatsApp", True, ("whatsapp.com",), r"/channel/[\w-]+/?"),
    ("Telegram", True, ("t.me", "telegram.me"), r"/(?!share|iv\b|proxy)(?:joinchat/)?\+?[\w-]+/?"),
    ("Slack", True, ("join.slack.com",), r"/t/[\w-]+/shared_invite/[\w~-]+/?"),
    ("Instagram", False, ("instagram.com",), r"/(?!p/|reels?/|stories/|explore/|accounts/)[\w.]+/?"),
    ("LinkedIn", False, ("linkedin.com", "in.linkedin.com"), r"/(?:company|school|showcase|in)/[^/]+(?:/home)?/?"),
    ("X", False, ("x.com", "twitter.com"), r"/(?!intent|share|home|hashtag|search|i/)\w+/?"),
    ("YouTube", False, ("youtube.com",), r"/(?:@[\w.-]+|(?:channel|c|user)/[\w.-]+)/?"),
    ("Facebook", False, ("facebook.com",), r"/(?!sharer|share|dialog|plugins|login|events/|groups/)[\w.-]+/?"),
]
_URL = re.compile(r"https?://[^\s\"'<>\\)\]]+", re.I)
_COMMON = {"hackathon", "hack", "national", "college", "institute", "university", "engineering", "technology", "india",
           "event", "events", "fest", "tech", "club", "the", "and", "for", "www", "com", "org", "vercel", "app", "github", "netlify"}


def _flat(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def _read(url: str) -> tuple[str, bool, str, str] | None:
    """(kind, is it a chat, clean link, name), or None if it isn't a link we show."""
    try:
        parts = urlsplit(html.unescape(url).strip().rstrip(".,;:!*"))
        host = (parts.hostname or "").removeprefix("www.").removeprefix("m.")
    except ValueError:
        return None
    if parts.scheme not in ("http", "https"):
        return None
    for kind, chat, hosts, shape in KINDS:
        if host in hosts and re.fullmatch(shape, parts.path):
            path, query = parts.path.rstrip("/"), ""
            if path == "/profile.php":
                page = parse_qs(parts.query).get("id", [""])[0]
                if not page.isdigit():
                    return None
                query = "?id=" + page
            handle = path.removesuffix("/home").split("/")[-1].lstrip("@")
            if chat:
                name = "Channel" if "/channel/" in path else "Invite link"
                if kind == "Telegram" and "+" not in path and "joinchat" not in path:
                    name = "@" + handle
            else:
                name = "Page" if query or handle.isdigit() or "/channel/" in path else handle if kind == "LinkedIn" else "@" + handle
            return kind, chat, f"https://{host}{path}{query}", name[:60]
    return None


def cleaned(texts) -> set[str]:
    return {got[2] for text in texts for link in _URL.findall(text) if (got := _read(link))}


def find(texts: list[str], url: str, where: str, about: str = "") -> list[dict]:
    """Links in the texts. On a whole website, pass `about` (its name and address) so that
    team members' profiles can be told apart from the event's own."""
    words = {_flat(w) for w in re.split(r"[\s./:|–—-]+", about)} | {_flat(about.split("\n")[0])}
    words = {w for w in words if len(w) > 2 and w not in _COMMON and not w.isdigit()}
    found: dict[str, dict[str, dict]] = {}
    for text in texts:
        for link in _URL.findall(text or ""):
            if not (got := _read(link)):
                continue
            kind, chat, clean, name = got
            ours = any(w in _flat(name) for w in words)
            if "/in/" in clean and not ours:
                continue
            found.setdefault(kind, {}).setdefault(clean.lower(), {
                "kind": kind, "chat": chat, "name": name, "link": clean, "url": url, "where": where, "ours": ours})
    out = []
    for links in found.values():
        rows = list(links.values())
        if not rows[0]["chat"]:
            ours = [r for r in rows if r["ours"]]
            rows = (ours or (rows if len(rows) <= 2 else []))[:2]
        out += rows[:3]
    return merge(out)


def merge(*groups: list[dict]) -> list[dict]:
    """One list without repeats: chats first, in the order of KINDS."""
    seen, order = {}, [k[0] for k in KINDS]
    for row in (r for g in groups for r in g):
        seen.setdefault(row["link"].lower(), {k: v for k, v in row.items() if k != "ours"})
    return sorted(seen.values(), key=lambda r: order.index(r["kind"]))[:16]
