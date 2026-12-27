"""Reads web pages that strangers paste in, without letting them reach private systems.

Every connection resolves the host itself, refuses non-public addresses, and connects to
the address it checked, so a host cannot pass the check and then point somewhere else.
"""
import ipaddress
import socket
import threading
import time
from dataclasses import dataclass
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit
from urllib.robotparser import RobotFileParser

import httpcore
import httpx

from .config import settings

AGENT = "HackCheckBot/0.1"
MAX_BYTES = 5_000_000
TIMEOUT = 15
TOTAL_SECONDS = 30


class FetchError(Exception):
    """Carries a message that is safe to show to the person who pasted the link."""


@dataclass
class Page:
    url: str
    status: int
    content: bytes
    content_type: str
    rendered: bool = False

    @property
    def text(self) -> str:
        charset = "utf-8"
        if "charset=" in self.content_type:
            charset = self.content_type.split("charset=")[1].split(";")[0].strip("\"' ")
        try:
            return self.content.decode(charset, "replace")
        except LookupError:
            return self.content.decode("utf-8", "replace")


def clean_url(raw: str) -> str:
    raw = raw.strip()
    if "://" not in raw:
        raw = "https://" + raw
    try:
        parts = urlsplit(raw)
        port = parts.port
    except ValueError:
        raise FetchError("That doesn't look like a web link.")
    if parts.scheme not in ("http", "https") or not parts.hostname or "." not in parts.hostname:
        raise FetchError("That doesn't look like a web link.")
    if parts.username or parts.password or port not in (None, 80, 443):
        raise FetchError("That kind of link isn't supported.")
    if len(raw.encode()) > 1200:
        raise FetchError("That link is too long.")
    query = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True)
             if not k.lower().startswith("utm_") and k.lower() not in ("fbclid", "gclid", "lb", "ref")]
    return urlunsplit((parts.scheme, parts.netloc.lower(), parts.path or "/", urlencode(query), ""))


def public_address(host: str, port: int) -> str:
    try:
        found = {info[4][0] for info in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)}
    except (OSError, UnicodeError):
        raise FetchError("We couldn't find that website.")
    addresses = [ipaddress.ip_address(a.split("%")[0]) for a in found]
    for a in addresses:
        inner = getattr(a, "ipv4_mapped", None) or getattr(a, "sixtofour", None) or a
        if not a.is_global or not inner.is_global or a.is_multicast:
            raise FetchError("That link points to a private address, so we can't open it.")
    if not addresses:
        raise FetchError("We couldn't find that website.")
    return str(sorted(addresses, key=lambda a: a.version)[0])


class _PublicOnly(httpcore.SyncBackend):
    def connect_tcp(self, host, port, **kwargs):
        return super().connect_tcp(public_address(host, port), port, **kwargs)

    def connect_unix_socket(self, *args, **kwargs):
        raise FetchError("That kind of link isn't supported.")


def _client() -> httpx.Client:
    transport = httpx.HTTPTransport()
    transport._pool = httpcore.ConnectionPool(
        ssl_context=httpx.create_ssl_context(), network_backend=_PublicOnly())
    return httpx.Client(transport=transport, timeout=TIMEOUT, trust_env=False,
                        headers={"User-Agent": f"Mozilla/5.0 (compatible; {AGENT})",
                                 "Accept-Language": "en"})


def get(url: str, *, limit: int = MAX_BYTES) -> Page:
    """GET one URL, checking every redirect the same way as the first address."""
    deadline = time.monotonic() + TOTAL_SECONDS
    try:
        with _client() as client:
            for _ in range(6):
                url = clean_url(url)
                with client.stream("GET", url) as r:
                    if r.is_redirect:
                        url = urljoin(url, r.headers.get("location", ""))
                        continue
                    body = bytearray()
                    for chunk in r.iter_bytes():
                        body += chunk
                        if len(body) > limit:
                            raise FetchError("That page is too large to read.")
                        if time.monotonic() > deadline:
                            raise FetchError("That website took too long to answer.")
                    return Page(url, r.status_code, bytes(body), r.headers.get("content-type", ""))
    except httpx.TimeoutException:
        raise FetchError("That website took too long to answer.")
    except (httpx.HTTPError, httpcore.NetworkError, httpcore.ProtocolError, httpx.InvalidURL):
        raise FetchError("We couldn't open that website.")
    raise FetchError("That link redirects too many times.")


_robots: dict[str, tuple[float, RobotFileParser | None]] = {}


def allowed(url: str) -> bool:
    parts = urlsplit(url)
    origin = f"{parts.scheme}://{parts.netloc}"
    cached = _robots.get(origin)
    if not cached or time.monotonic() - cached[0] > 3600:
        parser = None
        try:
            page = get(origin + "/robots.txt", limit=500_000)
            if page.status == 200:
                parser = RobotFileParser()
                parser.parse(page.text.splitlines())
        except FetchError:
            pass
        if len(_robots) > 500:
            _robots.clear()
        cached = _robots[origin] = (time.monotonic(), parser)
    return cached[1] is None or cached[1].can_fetch(AGENT, url)


def read(url: str) -> Page:
    """Read a page as a visitor would, honouring the site's rules for robots."""
    url = clean_url(url)
    if not allowed(url):
        raise FetchError("That website asks automated tools not to read this page.")
    page = get(url)
    if page.status in (401, 403, 429):
        raise FetchError("That website blocks automated reading, so we can't check this link.")
    if page.status == 404:
        raise FetchError("That page doesn't exist any more.")
    if page.status >= 400:
        raise FetchError(f"That website answered with an error ({page.status}).")
    if page.content_type and "html" not in page.content_type and "json" not in page.content_type:
        raise FetchError("That link isn't a web page.")
    return page


_browser_slot = threading.Semaphore(2)


def render(url: str) -> Page:
    """Load a page that needs JavaScript.

    The browser has no network of its own: name lookups are switched off, and each request
    it makes is carried out by get() above, with the same address checks.
    """
    if not settings.browser_enabled:
        raise FetchError("That page needs a full browser to read, which is switched off here.")
    from playwright.sync_api import Error, sync_playwright
    url = clean_url(url)
    deadline = time.monotonic() + TOTAL_SECONDS
    count = 0

    def carry(route):
        nonlocal count
        count += 1
        req = route.request
        try:
            if (req.method != "GET" or count > 150 or time.monotonic() > deadline
                    or req.resource_type in ("image", "media", "font", "stylesheet")):
                return route.abort()
            got = get(req.url)
            route.fulfill(status=got.status, body=got.content,
                          headers={"content-type": got.content_type or "text/plain",
                                   "access-control-allow-origin": "*"})
        except FetchError:
            route.abort()

    if not _browser_slot.acquire(timeout=20):
        raise FetchError("We're busy right now. Please try again in a minute.")
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=[
                "--host-resolver-rules=MAP * ~NOTFOUND",
                "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"])
            try:
                context = browser.new_context(service_workers="block", accept_downloads=False)
                context.route("**/*", carry)
                context.route_web_socket("**/*", lambda ws: ws.close())
                tab = context.new_page()
                tab.goto(url, wait_until="domcontentloaded", timeout=TOTAL_SECONDS * 1000)
                try:
                    tab.wait_for_load_state("networkidle", timeout=8000)
                except Error:
                    pass
                html = tab.content()
                return Page(url, 200, html.encode(), "text/html; charset=utf-8", rendered=True)
            finally:
                browser.close()
    except Error:
        raise FetchError("We couldn't load that page.")
    finally:
        _browser_slot.release()
