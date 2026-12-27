import base64
import copy
import json
import time
from datetime import date, timedelta
from json import dumps

import httpx
import pytest
from fastapi.testclient import TestClient

from app import ai, analysis, fetch, main, service, socials
from app.config import Settings
from app.db import Event, SessionLocal
from app.readers import html_text, not_cash, paid_later, prize_rows, text_facts

URL = "https://unstop.com/hackathons/codesprint-1234567"


def check(client, **extra):
    r = client.post("/api/check", json={"url": URL} | extra)
    assert r.status_code == 200, r.text
    return r.json()


def recheck():
    with SessionLocal() as db:
        return service.recheck_saved(db)


def test_report_has_facts_with_sources(client):
    d = check(client)
    assert {k: v["value"] for k, v in d["facts"].items()} == {
        "deadline": "10 Mar 2027, 23:59", "team": "2–4", "fee": "Free to register", "venue": "Online", "dates": "13–14 Mar 2027"}
    assert all(f["url"].startswith("https://") and f["where"] for f in d["facts"].values())
    assert d["clashes"] is None and d["saved"] is False


def test_mismatches_inside_listing(client):
    found = {m["field"]: (m["a"]["value"], m["b"]["value"]) for m in check(client)["mismatches"]}
    assert found == {"team": ("2–4", "1–3"), "fee": ("Free to register", "₹500 per team")}


@pytest.mark.parametrize("charged,said,agrees", [
    ("250", "250", True), ("600", "150p", True), ("250", "250,1499", False), ("0", "399", False),
    ("500", "0", False), ("0", "0", True), ("150", "400p", False)])
def test_fee_comparison(charged, said, agrees):
    assert analysis._agree("fee", charged, said) is agrees


def test_charged_fee_comes_from_the_listing(client, web):
    web["listing"]["payment_services"] = [{"required": 1, "amount": 500}]
    d = check(client)
    assert d["facts"]["fee"]["value"] == "₹500"
    assert "fee" not in [m["field"] for m in d["mismatches"]]


def test_later_fee_in_round_notes_is_found(client, web):
    web["listing"]["details"] = "<p>Teams of 2-4 members</p>"
    web["listing"]["rounds"][1]["details"][0]["display_text"] = "<p>Participation fee: ₹399 per shortlisted team</p>"
    assert [(m["field"], m["b"]["value"]) for m in check(client)["mismatches"]] == [("fee", "₹399 per shortlisted team")]


def test_deadline_moving_by_hours_is_a_change(signed_in, web):
    signed_in.put(f"/api/saved/{check(signed_in)['id']}")
    web["listing"]["regnRequirements"]["end_regn_dt"] = "2027-03-10T18:00:00+05:30"
    assert recheck()["changed"] == 1


def test_finished_events_are_not_rechecked(signed_in, web):
    for r in web["listing"]["rounds"]:
        r["details"][0] |= {"start_date": "2025-03-01T09:00:00+05:30", "end_date": "2025-03-02T09:00:00+05:30"}
    signed_in.put(f"/api/saved/{check(signed_in)['id']}")
    assert recheck()["checked"] == 0


def test_mismatch_with_second_site(client, web):
    web["listing"]["details"] = ""
    web["pages"]["https://club.example.org/sprint"] = "<h1>Sprint</h1><p>Registration deadline: 5 March 2027</p><p>Venue: Pune</p>"
    d = check(client, official_url="club.example.org/sprint")
    assert {m["field"] for m in d["mismatches"]} == {"deadline", "venue"}


def test_second_link_failure_keeps_report(client):
    d = check(client, official_url="https://gone.example.org/")
    assert d["title"] == "CodeSprint" and "couldn't compare" in d["compare_note"]


def test_history_only_lists_this_organisers_finished_events(client):
    h = check(client)["history"]
    assert [e["title"] for e in h["events"]] == ["CodeSprint 2025"]


def test_questions_cover_missing_and_conflicting(client):
    q = check(client)["questions"]
    assert "Prizes" in q["missing"] and "What are the prizes?" in q["message"]
    assert "Registration looks free, but the page also mentions ₹500 per team. What will we have to pay" in q["message"]
    assert "Travel and stay" not in q["missing"]      # online event


def test_recent_report_is_reused(client, web):
    check(client)
    n = web["reads"]
    check(client)
    assert web["reads"] == n


def test_saved_event_change_creates_one_alert(signed_in, web):
    d = check(signed_in)
    signed_in.put(f"/api/saved/{d['id']}")
    web["listing"]["region"] = "offline"
    assert recheck()["changed"] == 1
    assert recheck()["changed"] == 0
    alerts = signed_in.get("/api/alerts").json()
    assert [(a["label"], a["old"], a["new"]) for a in alerts] == [("Venue", "Online", "Pune (in person)")]
    assert signed_in.get("/api/me").json()["unread"] == 1
    signed_in.post("/api/alerts/read")
    assert signed_in.get("/api/me").json()["unread"] == 0


def test_missing_fact_is_not_a_change_and_does_not_hide_the_next_one(signed_in, web):
    signed_in.put(f"/api/saved/{check(signed_in)['id']}")
    regn = web["listing"].pop("regnRequirements")
    assert recheck()["changed"] == 0
    web["listing"]["regnRequirements"] = regn | {"end_regn_dt": "2027-03-12T23:59:00+05:30"}
    assert recheck()["changed"] == 1


def test_one_failure_does_not_stop_the_others(signed_in, monkeypatch):
    signed_in.put(f"/api/saved/{check(signed_in)['id']}")
    monkeypatch.setattr(service, "build", lambda *a: 1 / 0)
    assert recheck() == {"checked": 0, "changed": 0, "failed": 1, "left": 0}


def test_exam_clash_counts_only_days_you_attend(signed_in):
    signed_in.post("/api/exams", json={"title": "Maths", "start": "2027-03-14"})
    signed_in.post("/api/exams", json={"title": "Physics", "start": "2027-02-10"})   # inside the online idea round
    signed_in.post("/api/exams", json={"title": "Art", "start": "2027-03-10"})        # deadline day
    assert [(c["kind"], c["with"], c["start"]) for c in check(signed_in)["clashes"]] == [
        ("exam", "Maths", "2027-03-14"), ("deadline", "Art", "2027-03-10")]


def test_clash_between_saved_events(signed_in, web):
    web["pages"]["https://other.example.org/"] = "<title>Other</title><p>Event date: 14 March 2027</p><p>Venue: Delhi</p>"
    other = signed_in.post("/api/check", json={"url": "https://other.example.org/"}).json()
    signed_in.put(f"/api/saved/{other['id']}")
    assert [(c["kind"], c["event_id"]) for c in check(signed_in)["clashes"]] == [("event", other["id"])]


def test_exam_dates_must_be_in_order(signed_in):
    assert signed_in.post("/api/exams", json={"title": "x", "start": "2027-03-14", "end": "2027-03-01"}).status_code == 422


def test_people_cannot_touch_each_others_data(signed_in):
    exam = signed_in.post("/api/exams", json={"title": "Maths", "start": "2027-03-14"}).json()
    with TestClient(main.app, headers={"x-hackcheck": "1"}) as other:
        other.post("/api/signup", json={"email": "b@example.com", "password": "long enough"})
        assert other.get("/api/exams").json() == []
        other.delete(f"/api/exams/{exam['id']}")
    assert len(signed_in.get("/api/exams").json()) == 1


def test_private_pages_need_sign_in(client):
    for path in ("saved", "exams", "alerts"):
        assert client.get(f"/api/{path}").status_code == 401


def test_sign_in_and_out(signed_in):
    signed_in.post("/api/logout")
    assert signed_in.get("/api/me").json() is None
    bad = {"email": "a@example.com", "password": "wrong password"}
    assert signed_in.post("/api/login", json=bad).status_code == 401
    assert signed_in.post("/api/login", json={"email": " A@Example.com", "password": "long enough"}).status_code == 200
    assert signed_in.get("/api/me").json()["email"] == "a@example.com"


def test_logout_ends_a_copied_session(signed_in):
    stolen = signed_in.cookies[main.COOKIE]
    signed_in.post("/api/logout")
    signed_in.cookies.set(main.COOKIE, stolen)
    assert signed_in.get("/api/me").json() is None


def test_login_tries_are_limited(client):
    codes = [client.post("/api/login", json={"email": "a@example.com", "password": "wrong password"}).status_code for _ in range(11)]
    assert codes[-1] == 429 and codes[0] == 401


def test_delete_account_removes_everything(signed_in):
    signed_in.post("/api/exams", json={"title": "Maths", "start": "2027-03-14"})
    signed_in.put(f"/api/saved/{check(signed_in)['id']}")
    ok = {"email": "a@example.com", "password": "long enough"}
    assert signed_in.request("DELETE", "/api/me", json=ok | {"password": "wrong password"}).status_code == 401
    assert signed_in.request("DELETE", "/api/me", json=ok).status_code == 200
    assert signed_in.post("/api/login", json=ok).status_code == 401
    with SessionLocal() as db:
        assert db.query(Event).count() == 1     # the public report stays


def test_email_links(signed_in, monkeypatch):
    sent = []
    monkeypatch.setattr(main.mail, "enabled", lambda: True)
    monkeypatch.setattr(main.mail, "send", lambda to, subject, body: sent.append(body))
    token = lambda: sent[-1].split("#")[1].split()[0]
    signed_in.post("/api/verify/send")
    assert signed_in.post("/api/verify", json={"token": token()}).status_code == 200
    assert signed_in.get("/api/me").json()["verified"] is True
    assert signed_in.post("/api/verify", json={"token": token()}).status_code == 400
    signed_in.post("/api/forgot", json={"email": "a@example.com"})
    assert signed_in.post("/api/reset", json={"token": token(), "password": "brand new one"}).status_code == 200
    assert signed_in.post("/api/login", json={"email": "a@example.com", "password": "long enough"}).status_code == 401


def test_limits_restart_after_the_window(client, monkeypatch):
    bad = {"email": "a@example.com", "password": "wrong password"}
    for _ in range(11):
        last = client.post("/api/login", json=bad).status_code
    assert last == 429
    later = main.time.time() + 601
    monkeypatch.setattr(main.time, "time", lambda: later)
    assert client.post("/api/login", json=bad).status_code == 401


def test_cron_needs_its_secret(signed_in, web):
    signed_in.put(f"/api/saved/{check(signed_in)['id']}")
    web["listing"]["region"] = "offline"
    assert signed_in.get("/api/cron/recheck").status_code == 401
    assert signed_in.get("/api/cron/recheck", headers={"authorization": "Bearer nope"}).status_code == 401
    assert signed_in.get("/api/cron/recheck", headers={"authorization": "Bearer test-secret"}).json()["changed"] == 1
    assert signed_in.get("/api/me").json()["unread"] == 1


def test_recheck_stops_when_time_runs_out(signed_in):
    signed_in.put(f"/api/saved/{check(signed_in)['id']}")
    with SessionLocal() as db:
        assert service.recheck_saved(db, seconds=-1) == {"checked": 0, "changed": 0, "failed": 0, "left": 1}


def test_forwarded_address_is_only_trusted_when_told(client, monkeypatch):
    def last_code(n):
        return [client.post("/api/forgot", json={"email": "a@example.com"}, headers={"x-forwarded-for": f"9.9.9.{i}"}).status_code
                for i in range(n)][-1]
    monkeypatch.setattr(main.settings, "trust_proxy", True)
    assert last_code(7) == 503
    monkeypatch.setattr(main.settings, "trust_proxy", False)
    assert last_code(7) == 429


def test_settings_on_vercel():
    hosted = Settings(vercel=True, database_url="postgres://u:p@h/d", VERCEL_PROJECT_PRODUCTION_URL="site.example", _env_file=None)
    assert hosted.database_url == "postgresql+psycopg://u:p@h/d"
    assert (hosted.secure_cookies, hosted.trust_proxy, hosted.browser_enabled, hosted.recheck_hours) == (True, True, False, 0)
    with pytest.raises(ValueError, match="DATABASE_URL is missing"):
        Settings(vercel=True, database_url="sqlite:///x.db", _env_file=None)


def test_longest_link_can_be_stored(client, web):
    url = "https://long.example.org/" + "a" * 1170
    web["pages"][url] = "<p>Venue: Pune</p>"
    assert client.post("/api/check", json={"url": url, "official_url": url}).status_code == 200
    assert client.post("/api/check", json={"url": url + "a" * 40}).status_code == 422


def test_other_sites_cannot_post(client):
    assert client.post("/api/logout", headers={"x-hackcheck": ""}).status_code == 403


def test_page_without_details_is_an_error(client, web):
    web["pages"]["https://blank.example.org/"] = "<p>" + "Hello there. " * 200 + "</p>"
    r = client.post("/api/check", json={"url": "blank.example.org"})
    assert r.status_code == 422 and "couldn't find event details" in r.json()["detail"]


def test_devfolio_page(client, web):
    data = {"name": "Chain Fest", "team_min": 2, "team_max": 4, "timezone": "Asia/Calcutta", "is_online": False, "city": "Kalyani",
            "starts_at": "2027-02-05T03:30:00+00:00", "ends_at": "2027-02-06T11:30:00+00:00",
            "settings": {"reg_ends_at": "2027-01-15T18:31:00+00:00"}, "desc": "<p>Teams of 1-3 members</p>"}
    web["pages"]["https://chainfest.devfolio.co/"] = ("<p>Registration costs?</p><p>Nada.</p><script id='__NEXT_DATA__' type='application/json'>"
                                                     + json.dumps({"props": {"pageProps": {"hackathon": data}}}) + "</script>")
    d = client.post("/api/check", json={"url": "chainfest.devfolio.co"}).json()
    assert {k: v["value"] for k, v in d["facts"].items()} == {
        "deadline": "16 Jan 2027, 00:01", "team": "2–4", "venue": "Kalyani (in person)", "dates": "5–6 Feb 2027", "fee": "Free"}
    assert [m["field"] for m in d["mismatches"]] == ["team"]


@pytest.mark.parametrize("url", [
    "http://127.0.0.1/", "http://10.0.0.1/", "http://192.168.1.1/", "http://169.254.169.254/latest",
    "http://localhost/", "http://[::1]/", "file:///etc/passwd", "http://a:b@example.com/", "http://example.com:22/",
    "http://[::ffff:127.0.0.1]/", "http://0.0.0.0/"])
def test_private_addresses_are_refused(url):
    with pytest.raises(fetch.FetchError):
        fetch.get(url)


def test_host_that_resolves_to_private_address(monkeypatch):
    monkeypatch.setattr(fetch.socket, "getaddrinfo", lambda *a, **k: [
        (2, 1, 6, "", ("93.184.216.34", 80)), (2, 1, 6, "", ("127.0.0.1", 80))])
    with pytest.raises(fetch.FetchError, match="private"):
        fetch.get("http://sneaky.example.com/")


@pytest.mark.parametrize("text,field,key", [
    ("Last date to register: 5th March 2027", "deadline", "2027-03-05"),
    ("Register by March 5, 2027", "deadline", "2027-03-05"),
    ("Registration closes on 05/03/2027", "deadline", "2027-03-05"),
    ("Team size: 2 to 4", "team", "2-4"),
    ("teams of up to 5", "team", "?-5"),
    ("No registration fee", "fee", "0"),
    ("Entry fee is Rs. 1,250 per person", "fee", "1250p"),
    ("Registration Fee: Free\nPrize Pool: ₹15,000", "fee", "0"),
    ("Registration Fee:\nFree (₹0).", "fee", "0"),
    ("Fee:\nnone.", "fee", "0"),
    ("There is no registration fee.\nPrizes of ₹5,000", "fee", "0"),
    ("Consolation prizes:\n₹5,000 each\nRegistration Fees:\n₹100 per member", "fee", "100p"),
    ("Round 1 is free. If you qualify, a fee of ₹149 per team is required.", "fee", "149"),
    ("Only shortlisted teams pay the ₹1,000 RSVP fee per team.", "fee", "1000"),
    ("the registration payment details (100 INR per team)", "fee", "100"),
    ("Registration Fee: ₹250 Per Team\nRegistration Fee: ₹1,499 per shortlisted team.", "fee", "250,1499"),
    ("Take part individually or in teams of 2-6 members", "team", "?-6"),
    ("Prize pool of ₹2.5 lakh", "prize", "250000"),
    ("Accommodation will not be provided", "travel", "accommodation will not be provided"),
])
def test_reading_plain_text(text, field, key):
    assert text_facts(text, "u", "w")[field].key == key


def test_plain_text_does_not_invent_facts():
    assert text_facts("In 2020-2024 we grew. Travel with us! Members love it.", "u", "w") == {}


# ---------- AI ----------

MESSY = """<title>HackVerse 2027</title><h1>HackVerse 2027</h1><p>Come build with us at the Main Auditorium, Dehradun!</p>
<p>Get your forms in before the 5th of March, folks.</p><p>Bring one to four friends. Squads are 2 to 4 strong.</p>
<p>If you get picked, each squad chips in Rs. 750/- for kits.</p><p>We meet on 20 and 21 March.</p>
<p>Winners share 2 goodies and ₹1.5 lakh.</p><p>Any college student may join.</p><p>Hostel beds are on us.</p>
<p>Ask Riya: riya@example.com or +91 98765 43210</p>"""
SITE = "https://hackverse.example.com/"
GOOD = {
    "deadline": {"date": "2027-03-05", "quote": "Get your forms in before the 5th of March"},
    "team": {"min": 2, "max": 4, "quote": "Squads are 2 to 4 strong"},
    "fee": [{"amount": 750, "per": "team", "quote": "each squad chips in Rs. 750/- for kits"}],
    "venue": {"mode": "in person", "place": "Main Auditorium, Dehradun", "quote": "Come build with us at the Main Auditorium, Dehradun!"},
    "dates": {"start": "2027-03-20", "end": "2027-03-21", "quote": "We meet on 20 and 21 March."},
    "prize": {"amount": 150000, "quote": "Winners share 2 goodies and ₹1.5 lakh."},
    "eligibility": {"quote": "Any college student may join."},
    "travel": {"quote": "Hostel beds are on us."},
}


@pytest.fixture
def gemini(monkeypatch, web):
    """A pretend Gemini: tests change gemini['said'] or gemini['status']."""
    state = {"said": copy.deepcopy(GOOD), "status": 200, "done": "completed", "sent": []}

    def post(url, json, headers, timeout):
        state["sent"].append(json)
        steps = [{"type": "thought", "signature": "x"},
                 {"type": "model_output", "content": [{"type": "text", "text": dumps(state["said"])}]}]
        return httpx.Response(state["status"], json={"status": state["done"], "steps": steps})

    monkeypatch.setattr(ai.settings, "gemini_api_key", "test-key")
    monkeypatch.setattr(ai, "_paused_until", 0.0)
    monkeypatch.setattr(ai.httpx, "post", post)
    monkeypatch.setattr(service, "FRESH", timedelta(0))
    web["pages"][SITE] = MESSY
    return state


def test_ai_reads_a_messy_page(client, gemini):
    d = check(client, url=SITE)
    assert {k: (f["value"], f["key"]) for k, f in d["facts"].items()} == {
        "deadline": ("5 Mar 2027", "2027-03-05"), "team": ("2–4", "2-4"), "fee": ("₹750 per team", "750"),
        "venue": ("Main Auditorium, Dehradun", "main auditorium, dehradun"),
        "dates": ("20–21 Mar 2027", "2027-03-20/2027-03-21"), "prize": ("₹1,50,000", "150000"),
        "eligibility": ("Any college student may join.", "any college student may join."),
        "travel": ("Hostel beds are on us.", "hostel beds are on us.")}
    assert all(f["by"] == "ai" and f["quote"] and f["url"] == SITE for f in d["facts"].values())
    assert "seen" not in d and d["rounds"][0]["start"] == "2027-03-20"


def test_ai_is_sent_no_contact_details_or_link(client, gemini):
    check(client, url=SITE)
    sent = dumps(gemini["sent"][0])
    assert "riya@" not in sent and "43210" not in sent and SITE not in sent and "test-key" not in sent
    assert gemini["sent"][0]["store"] is False


@pytest.mark.parametrize("field,answer", [
    ("deadline", {"date": "2027-03-09", "quote": "Get your forms in before the 5th of March"}),         # wrong day
    ("deadline", {"date": "2027-04-05", "quote": "Get your forms in before the 5th of March"}),         # wrong month
    ("deadline", {"date": "2028-03-05", "quote": "Get your forms in before the 5th of March"}),         # year not on the page
    ("deadline", {"date": "2027-03-08", "quote": "Registration closes on 8 March 2027"}),               # invented quote
    ("deadline", {"date": "soon", "quote": "Get your forms in before the 5th of March"}),
    ("dates", {"start": "2027-03-21", "end": "2027-03-20", "quote": "We meet on 20 and 21 March."}),
    ("team", {"min": 1, "max": 6, "quote": "Squads are 2 to 4 strong"}),
    ("fee", [{"amount": 75, "per": "team", "quote": "each squad chips in Rs. 750/- for kits"}]),
    ("fee", [{"amount": 500, "per": "team", "quote": "Entry fee is Rs. 500"}]),
    ("fee", "free"),
    ("prize", {"amount": 200000, "quote": "Winners share 2 goodies and ₹1.5 lakh."}),
    ("venue", {"mode": "in person", "place": "IIT Bombay", "quote": "Come build with us at the Main Auditorium, Dehradun!"}),
    ("venue", {"mode": "online", "quote": "Come build with us at the Main Auditorium, Dehradun!"}),
    ("travel", {"quote": "All travel is fully reimbursed."}),
    ("eligibility", None),
    ("eligibility", {"quote": "Winners share 2 goodies and ₹1.5 lakh."}),        # real words, wrong question
    ("travel", {"quote": "Get your forms in before the 5th of March"}),
])
def test_ai_answers_the_page_does_not_support_are_dropped(client, gemini, field, answer):
    gemini["said"][field] = answer
    facts = check(client, url=SITE)["facts"]
    assert field not in facts and len(facts) == 7


def test_ai_free_needs_words_about_joining(client, gemini, web):
    web["pages"][SITE] = MESSY.replace("If you get picked, each squad chips in Rs. 750/- for kits.",
                                       "Free pizza all night. You pay nothing, joining is free.")
    del gemini["said"]["fee"]
    gemini["said"]["free"] = {"quote": "Free pizza all night."}
    assert "fee" not in check(client, url=SITE)["facts"]
    gemini["said"]["free"] = {"quote": "You pay nothing, joining is free."}
    web["pages"][SITE] += "<p>New line</p>"
    assert check(client, url=SITE)["facts"]["fee"]["value"] == "Free"


def test_rules_win_over_ai(client, gemini, web):
    web["pages"][SITE] = MESSY + "<p>Registration deadline: 7 March 2027</p>"
    assert check(client, url=SITE)["facts"]["deadline"]["value"] == "7 Mar 2027"
    assert "deadline" not in gemini["sent"][0]["response_format"]["schema"]["properties"]


@pytest.mark.parametrize("status,done,calls", [(500, "completed", 2), (429, "completed", 1), (403, "completed", 1), (200, "incomplete", 2)])
def test_ai_failure_leaves_the_rules_working(client, gemini, web, status, done, calls):
    gemini["status"], gemini["done"] = status, done
    web["pages"][SITE] = MESSY + "<p>Registration deadline: 7 March 2027</p>"
    for _ in range(2):
        d = check(client, url=SITE)
        assert d["facts"]["deadline"]["value"] == "7 Mar 2027" and "prize" not in d["facts"]
    assert len(gemini["sent"]) == calls       # after a refusal, Gemini is left alone for a while


def test_ai_not_asked_without_a_key(client, gemini, monkeypatch):
    monkeypatch.setattr(ai.settings, "gemini_api_key", "")
    client.post("/api/check", json={"url": SITE})
    assert gemini["sent"] == []


def test_unchanged_page_is_not_sent_again_or_reported_as_changed(signed_in, gemini):
    event = check(signed_in, url=SITE)["id"]
    signed_in.put(f"/api/saved/{event}")
    gemini["said"]["venue"] = {"mode": "in person", "place": "Dehradun", "quote": "Main Auditorium, Dehradun!"}
    assert recheck()["changed"] == 0 and len(gemini["sent"]) == 1


def test_ai_wording_is_not_a_change_but_a_new_date_is(signed_in, gemini, web):
    event = check(signed_in, url=SITE)["id"]
    signed_in.put(f"/api/saved/{event}")
    web["pages"][SITE] = MESSY.replace("5th of March", "9th of March")
    gemini["said"]["venue"] = {"mode": "in person", "place": "Dehradun", "quote": "Main Auditorium, Dehradun!"}
    gemini["said"]["deadline"] = {"date": "2027-03-09", "quote": "before the 9th of March"}
    assert recheck()["changed"] == 1
    changes = signed_in.get(f"/api/events/{event}").json()["changes"]
    assert [(c["field"], c["old"], c["new"]) for c in changes] == [("deadline", "5 Mar 2027", "9 Mar 2027")]


def test_ai_outage_on_recheck_is_not_a_change(signed_in, gemini, web):
    event = check(signed_in, url=SITE)["id"]
    signed_in.put(f"/api/saved/{event}")
    web["pages"][SITE] = MESSY + "<p>Follow us!</p>"
    gemini["status"] = 500
    assert recheck()["changed"] == 0
    assert signed_in.get(f"/api/events/{event}").json()["facts"]["prize"]["value"] == "₹1,50,000"


@pytest.mark.parametrize("text,field,value", [      # wording taken from real event sites
    ("Schedule\nVenue\nUpdates\nFAQ\n03 · Venue\nCity Indoor Stadium, Chennai", "venue", "City Indoor Stadium, Chennai"),
    ("Schedule\nVenue\nUpdates", "venue", None),
    ("Will accommodation be provided?\nYes, accommodation will be provided on campus.", "travel", "Yes, accommodation will be provided on campus"),
    ("Will food and accommodation be provided?", "travel", None),
    ("₹30,000 Prize Pool\n₹199 / Participant", "prize", "₹30,000"),
    ("Entry fee ₹500\nPrizes\nCertificates for all", "prize", None),
    ("₹14 lakh combined prize value", "prize", "₹14,00,000"),
    ("Prizes worth ₹10,000 for third place\nTotal prizes & perks worth\n₹5L+", "prize", "₹5,00,000"),
    ("Online round · ₹400 / team\nOffline finale · ₹400 / person", "fee", "₹400 per team or ₹400 per person"),
    ("The ₹500 final-round fee includes food.\nFinalists pay ₹500 per person.", "fee", "₹500 per person"),
    ("The ₹500 final-round fee includes food.\nFinalists pay: ₹500 per person, which includes food.", "fee", "₹500 per person"),
    ("Shortlisted teams pay ₹200 + GST per participant", "fee", "₹200 per participant"),
    ("Accommodation is ₹350 per person per night", "fee", None),
    ("Accommodation is optional: ₹350 per person for one night", "fee", None),
    ("Vouchers worth ₹550 per member", "fee", None),
    ("Hackathon begins\nFebruary 18, 2027\nSee you on February 18–19, 2027", "dates", "18–19 Feb 2027"),
    ("Pre-registration closed on Dec 15, 2026", "deadline", None),
])
def test_wording_from_real_sites(text, field, value):
    fact = text_facts(text, "u", "w", own_site=True).get(field)
    assert (fact.value if fact else None) == value


def test_long_ai_quotes_end_on_a_word(client, gemini, web):
    rule = "Any student enrolled at a recognised college anywhere in the country may join, " + "including those from other departments " * 2 + "too."
    web["pages"][SITE] = MESSY.replace("Any college student may join.", rule)
    gemini["said"]["eligibility"] = {"quote": rule}
    value = check(client, url=SITE)["facts"]["eligibility"]["value"]
    assert len(value) <= 140 and value.endswith("…") and rule.startswith(value[:-1]) and rule[len(value) - 1] == " "


@pytest.mark.parametrize("old,new,alerts", [
    (("₹500", "500"), ("₹500 per person", "500p"), 0),
    (("₹500 per team", "500"), ("₹500 per person", "500p"), 1),
    (("₹500", "500"), ("₹600 per person", "600p"), 1),
])
def test_closer_reading_of_a_fee_is_not_a_change(old, new, alerts):
    a, b = ({"facts": {"fee": {"value": v, "key": k}}} for v, k in (old, new))
    assert len(analysis.changed(a, b)) == alerts


# ---------- college fests ----------

def test_fest_link_offers_its_events(client, web, monkeypatch):
    fest = {"id": 435116, "name": "Tryst", "opportunities": [
        {"title": "Old CTF", "public_url": "hackathons/old-ctf-1111111", "end_regn_dt": "2020-03-01 15:00:00+05:30"},
        {"title": "Newer CTF", "public_url": "hackathons/newer-ctf-1111112", "end_regn_dt": "2021-03-01 15:00:00+05:30"},
        {"title": "CodeSprint", "public_url": "hackathons/codesprint-1234567", "end_regn_dt": "2099-03-01 15:00:00+05:30"},
        {"title": "No date", "public_url": "events/no-date-1111113", "end_regn_dt": None},
        {"title": "Odd link", "public_url": "javascript:alert(1)"}]}
    read = fetch.read
    monkeypatch.setattr(fetch, "read", lambda url: fetch.Page(url, 200, dumps({"data": fest}).encode(), "application/json")
                        if url.endswith("/api/public/festival/435116") else read(url))
    link = "https://unstop.com/college-fests/tryst-iit-delhi-435116"
    got = client.post("/api/check", json={"url": link}).json()["fest"]
    assert got["title"] == "Tryst"
    assert [(e["title"], e["open"]) for e in got["events"]] == [
        ("CodeSprint", True), ("No date", True), ("Newer CTF", False), ("Old CTF", False)]
    assert client.post("/api/check", json={"url": got["events"][0]["url"]}).json()["title"] == "CodeSprint"
    assert "whole college fest" in check(client, official_url=link)["compare_note"]
    fest["opportunities"] = []
    assert client.post("/api/check", json={"url": link}).status_code == 422


# ---------- community and social links ----------

@pytest.mark.parametrize("link,shown", [
    ("https://discord.gg/9BpjC2TxeK", ("Discord", "https://discord.gg/9BpjC2TxeK")),
    ("https://discord.com/invite/abc123?utm=1", ("Discord", "https://discord.com/invite/abc123")),
    ("https://chat.whatsapp.com/I6Tjfb6vfgDAngbbjI3Xiy?s=cl&amp;p=a", ("WhatsApp", "https://chat.whatsapp.com/I6Tjfb6vfgDAngbbjI3Xiy")),
    ("https://t.me/+AbCdEf123", ("Telegram", "https://t.me/+AbCdEf123")),
    ("https://www.instagram.com/some.club/?hl=en", ("Instagram", "https://instagram.com/some.club")),
    ("https://twitter.com/someclub", ("X", "https://twitter.com/someclub")),
    ("https://www.facebook.com/profile.php?id=615&x=1", ("Facebook", "https://facebook.com/profile.php?id=615")),
    ("https://wa.me/919800000000", None),                              # someone's phone number
    ("https://www.linkedin.com/in/some-student/", None),               # someone's own profile
    ("https://twitter.com/intent/tweet?text=hi", None),
    ("https://www.facebook.com/sharer/sharer.php?u=x", None),
    ("https://t.me/share/url?url=x", None),
    ("https://www.instagram.com/p/Cxyz/", None),
    ("https://discord.com/channels/1/2", None),
    ("https://discord.gg.evil.com/9BpjC2TxeK", None),
    ("https://evil.com/https://discord.gg/abc", None),
    ("https://user:pw@evil.com/discord.gg", None),
    ("https://instagram.com", None),
])
def test_which_links_are_shown(link, shown):
    got = [(r["kind"], r["link"]) for r in socials.find([f'<a href="{link}">x</a>'], "u", "w")]
    assert got == ([shown] if shown else [])


def test_event_site_shows_its_own_profiles_not_the_team(client, web):
    web["pages"]["https://hackfoo.in/"] = "<title>HackFoo 2027</title><p>Registration deadline: 7 March 2027</p>" + "".join(
        f'<a href="{u}">x</a>' for u in ("https://instagram.com/riya_01", "https://instagram.com/hackfoo_2027", "https://instagram.com/dev.p",
                                       "https://www.linkedin.com/in/riya", "https://chat.whatsapp.com/C0jcG6eJ9kx1afpPby0YbJ"))
    d = check(client, url="https://hackfoo.in/")
    assert [(s["kind"], s["name"]) for s in d["socials"]] == [("WhatsApp", "Invite link"), ("Instagram", "@hackfoo_2027")]
    assert d["socials"][0]["where"] == "hackfoo.in" and d["changes"] == []


def test_unstop_and_second_site_links_are_combined(client, web):
    web["listing"]["details"] += '<p>Join <a href="https://discord.gg/abc123">us</a></p>'
    web["listing"]["organisation"]["social_links"] = [{"link": "https://www.linkedin.com/company/sample/"}, {"link": None}, "odd"]
    web["pages"]["https://club.example.org/x"] = "<p>Team size: 2-4</p><p>Same place: https://discord.gg/abc123</p><a href='https://t.me/sampleclub'>t</a>"
    d = check(client, official_url="https://club.example.org/x")
    assert [(s["kind"], s["where"]) for s in d["socials"]] == [
        ("Discord", "Unstop description"), ("Telegram", "club.example.org"), ("LinkedIn", "Organiser on Unstop")]


def test_no_links_is_an_empty_list(client):
    assert check(client)["socials"] == []


def test_event_group_comes_before_the_listing_sites_own(client, web):
    web["pages"]["https://list.example.org/a"] = (
        "<nav><a href='https://chat.whatsapp.com/SITEsitesite12345'>w</a></nav><p>Team size: 2-4</p>"
        "<p>Registration deadline: 7 March 2027</p><a href='https://chat.whatsapp.com/EVENTevent12345678'>join</a>"
        "<script type='application/ld+json'>{\"@type\": \"Organization\", \"sameAs\": [\"https://www.instagram.com/listclub\"]}</script>")
    d = check(client, url="https://list.example.org/a")
    assert [(s["link"][-8:], s["where"]) for s in d["socials"]] == [
        ("12345678", "list.example.org"), ("ite12345", "list.example.org, site menu or footer"), ("listclub", "list.example.org")]


# ---------- exams read from a file ----------

def test_confirmed_exams_are_added_together_without_repeats(signed_in):
    signed_in.post("/api/exams", json={"title": "Maths", "start": "2027-03-14"})
    rows = [{"title": "maths", "start": "2027-03-14"}, {"title": "Physics", "start": "2027-03-16", "end": "2027-03-17"},
            {"title": "Physics", "start": "2027-03-16", "end": "2027-03-17"}]
    assert signed_in.post("/api/exams/import", json={"exams": rows}).json() == {"added": 1, "skipped": 2}
    assert [e["title"] for e in signed_in.get("/api/exams").json()] == ["Maths", "Physics"]


def test_one_bad_exam_adds_nothing(signed_in, client):
    rows = [{"title": "Physics", "start": "2027-03-16"}, {"title": "Art", "start": "2027-03-16", "end": "2027-03-01"}]
    assert signed_in.post("/api/exams/import", json={"exams": rows}).status_code == 422
    assert signed_in.post("/api/exams/import", json={"exams": []}).status_code == 422
    many = [{"title": f"E{i}", "start": "2027-03-16"} for i in range(100)]
    for n, title in ((200, "a"), (200, "b"), (400, "c")):
        assert signed_in.post("/api/exams/import", json={"exams": [e | {"title": title + e["title"]} for e in many]}).status_code == n
    assert len(signed_in.get("/api/exams").json()) == 200
    client.cookies.clear()
    assert client.post("/api/exams/import", json={"exams": rows[:1]}).status_code == 401


def test_saved_events_give_the_days_for_the_calendar(signed_in):
    signed_in.put(f"/api/saved/{check(signed_in)['id']}")
    assert signed_in.get("/api/saved").json()[0]["days"] == [["2027-03-13", "2027-03-14"]]


# ---------- timeline and prizes ----------

def test_timeline_shows_registration_and_every_round(client, web):
    web["listing"]["rounds"][0]["details"][0]["display_text"] = "<p>Submit a PPT \U0001F447 https://example.com/x</p>"
    web["listing"]["regnRequirements"]["start_regn_dt"] = "2027-01-20T10:00:00+05:30"
    got = [(s["title"], s["when"], s["note"]) for s in check(client)["timeline"]]
    assert got == [("Registration", "20 Jan, 10:00 – 10 Mar 2027, 23:59", ""),
                   ("Idea round", "1 Feb – 10 Mar 2027", "Submit a PPT."),
                   ("Final", "13 Mar, 09:00 – 14 Mar 2027, 18:00", "")]


@pytest.mark.parametrize("ends,flagged", [("2027-03-09T18:59:00+05:30", True), ("2027-03-10T00:00:00+05:30", False),
                                          ("2027-03-10T23:59:00+05:30", False), ("2027-03-20T00:00:00+05:30", False)])
def test_first_round_closing_before_registration(client, web, ends, flagged):
    web["listing"]["rounds"][0]["details"][0]["end_date"] = ends
    d = check(client)
    assert any(m.get("early") == "Idea round" for m in d["mismatches"]) is flagged
    assert ("can we still take part" in d["questions"]["message"]) is flagged


def test_prizes_are_split_and_credits_are_not_cash(client, web):
    web["listing"]["prizes"] = [
        {"rank": "Winner", "cash": 50000, "others": " Rs 25000 + 25000 Ai credit + goodies "}, {"rank": "2", "cash": 30000, "others": ""},
        {"rank": "Participants", "certificate": 1}]
    d = check(client)
    assert [(p["rank"], p["amount"], p["credit"]) for p in d["prizes"]] == [("Winner", 50000, 25000), ("2nd prize", 30000, 0), ("Participants", None, 0)]
    assert d["prizes"][2]["detail"] == "Certificate" and d["facts"]["prize"]["value"] == "₹80,000 (₹55,000 in cash)"


@pytest.mark.parametrize("total,note,credit", [
    (50000, "Rs 25000 + 25000 Ai credit + goodies", 25000), (2000000, "Upto 20 Lakhs Incubation Support", 2000000),
    (10000, "₹10,000 cash prize and goodies", 0), (10000, "Trophy, goodies and certificates", 0), (5000, "Top 10 get vouchers", 0),
    (5000, "Vouchers worth 90000 credits", 0)])
def test_not_cash(total, note, credit):
    assert not_cash(total, note) == credit


@pytest.mark.parametrize("text,rows", [
    ("1st Prize: ₹25,000\n2nd Prize: ₹15,000\n3rd Prize: ₹10,000", [("1st Prize", 25000), ("2nd Prize", 15000), ("3rd Prize", 10000)]),
    ("Cash Prizes: ₹10,000 (1st) · ₹5,000 (2nd) · ₹3,000 (3rd)", [("1st prize", 10000), ("2nd prize", 5000), ("3rd prize", 3000)]),
    ("Winner - ₹12,000\nRunner up - ₹8,000", [("Winner", 12000), ("Runner up", 8000)]),
    ("₹10,000 for first place, ₹5,000 for second place", [("First place", 10000), ("Second place", 5000)]),
    ("Prize pool ₹1,00,000 for winners", []), ("First 50 teams pay ₹200. Second batch pays ₹300.", []),
])
def test_prize_rows(text, rows):
    assert [(r["rank"], r["amount"]) for r in prize_rows(text)] == rows


@pytest.mark.parametrize("text,paid", [
    ("eligible for this round and 2nd round will be paid for offline round", True), ("The final round is paid.", True),
    ("Registration fee will be announced later", True), ("Winners of the final round will be paid ₹5,000 prize money", False),
    ("The second round is free", False), ("Selected interns in the final round will be paid a stipend", False), ("No registration fee will be charged", False)])
def test_paid_later(text, paid):
    assert bool(paid_later(text, "u", "w")) is paid


def test_paid_later_round_is_an_extra_cost(client, web):
    web["listing"]["details"] = "<p>Second round will be paid.</p>"
    d = check(client)
    assert [(m["field"], m["b"]["value"]) for m in d["mismatches"]] == [("fee", "A later round is paid, amount not given")]
    assert "How much is it" in d["questions"]["message"]


def test_ai_steps_and_prizes_need_the_pages_words(client, gemini, web):
    web["pages"][SITE] += "<p>Round 1: idea pitch on 8 March</p><p>Demo day 21 March</p><p>Gold ₹90,000, Silver ₹60,000</p>"
    web["pages"][SITE] += "<p>Registration opens 1 February</p>"
    gemini["said"]["steps"] = [
        {"title": "Registration opens", "start": "2027-02-01", "quote": "Registration opens 1 February"},
        {"title": "Round 1", "start": "2027-03-08", "quote": "Round 1: idea pitch on 8 March"}, {"title": "Demo day", "start": "2027-03-21", "quote": "Demo day 21 March"},
        {"title": "Results", "start": "2027-03-25", "quote": "Results on 25 March"}, {"title": "Demo day two", "start": "2027-03-22", "quote": "Demo day 21 March"}]
    gemini["said"]["prizes"] = [{"rank": "Gold", "amount": 90000, "quote": "Gold ₹90,000"}, {"rank": "Silver", "amount": 60000, "quote": "Silver ₹60,000"},
                                {"rank": "Bronze", "amount": 30000, "quote": "Silver ₹60,000"}]
    for _ in range(2):          # the second read reuses the first answer
        d = check(client, url=SITE)
        assert [s["title"] for s in d["timeline"]] == ["Registration opens", "Round 1", "Demo day", "Event days"]
        assert d["timeline"][0]["when"] == "1 Feb – 5 Mar 2027"
        assert [(p["rank"], p["amount"], p["by"]) for p in d["prizes"]] == [("Gold", 90000, "ai"), ("Silver", 60000, "ai")]
    assert len(gemini["sent"]) == 1


def test_endless_words_do_not_hang_the_reader():
    start = time.monotonic()
    for junk in ("1" * 300_000, "1," * 150_000, "a" * 300_000):
        text_facts(ai.clean(html_text(f"<p>{junk}</p>")), "u", "w", own_site=True)
    assert time.monotonic() - start < 5


def test_long_travel_text_ends_on_a_word():
    text = "Overnight accommodation and resting spaces will be provided on campus for out-of-station participants during the whole duration of the hackathon and after it"
    value = text_facts(text, "u", "w")["travel"].value
    assert len(value) <= 140 and value.endswith("…") and text[len(value) - 1] == " "


# ---------- timetable pictures sent to Gemini ----------

PICTURE = base64.b64encode(b"\xff\xd8\xff\xe0 pretend picture").decode()
SHEET = {"days": [
    {"printed": "04-Jan-27", "weekday": "Monday", "date": "2027-01-04", "exams": [
        {"group": "CSE", "subject": "26MA101BSL Calculus for Engineers"}, {"group": "ECE", "subject": "No Exam"}]},
    {"printed": "05-Jan-27", "weekday": "Friday", "date": "2027-01-05", "exams": [{"group": "CSE", "subject": "26PH103BSL Engineering Physics"}]},
    {"printed": "06-Jan-27", "weekday": "", "date": "2027-02-16", "exams": [{"group": "CSE", "subject": "Ethics"}]}]}


def send(client, **change):
    return client.post("/api/exams/read-picture", json={"pictures": [PICTURE], "agreed": True} | change)


@pytest.fixture
def sheet(gemini, monkeypatch):
    gemini["said"] = copy.deepcopy(SHEET)
    monkeypatch.setattr(ai, "timetable", lambda said, today, real=ai.timetable: real(said, date(2026, 12, 28)))
    return gemini


def test_picture_is_read_checked_and_not_saved(signed_in, sheet):
    got = send(signed_in).json()["exams"]
    assert [(e["title"], e["start"], e["group"]) for e in got] == [
        ("Ethics", "", "CSE"),                                              # the date given isn't the one printed
        ("26MA101BSL Calculus for Engineers", "2027-01-04", "CSE"), ("26PH103BSL Engineering Physics", "2027-01-05", "CSE")]
    assert "couldn’t read this date" in got[0]["note"] and got[1]["note"] == "" and "says Friday, but this date is a Tuesday" in got[2]["note"]
    assert signed_in.get("/api/exams").json() == []
    sent = sheet["sent"][0]
    assert sent["store"] is False and sent["input"][0]["data"] == PICTURE and "a@example.com" not in dumps(sent)


@pytest.mark.parametrize("change", [{"agreed": False}, {"agreed": None}, {"pictures": []}, {"pictures": [PICTURE] * 5}, {"pictures": ["not base64!"]},
                                    {"pictures": [base64.b64encode(b"<svg>").decode()]}, {"pictures": [PICTURE + "A" * 4_000_000]}])
def test_picture_is_not_sent_without_a_yes_or_when_unfit(signed_in, sheet, change):
    assert send(signed_in, **change).status_code == 422 and sheet["sent"] == []


def test_picture_needs_sign_in_and_has_limits(client, signed_in, sheet):
    assert [send(signed_in).status_code for _ in range(11)] == [200] * 10 + [429]
    client.cookies.clear()
    assert send(client).status_code == 401 and len(sheet["sent"]) == 10


@pytest.mark.parametrize("status,done", [(500, "completed"), (429, "completed"), (200, "incomplete")])
def test_picture_failure_is_plain(signed_in, sheet, status, done):
    sheet["status"], sheet["done"] = status, done
    assert send(signed_in).status_code == 503


@pytest.mark.parametrize("said", [{}, {"days": None}, {"days": [{"printed": "x"}]}, {"days": [{"printed": 5, "date": None, "exams": "no"}]}])
def test_odd_timetable_answers_are_no_exams(signed_in, sheet, said):
    sheet["said"] = said
    assert send(signed_in).json() == {"exams": []}


def test_picture_reading_is_offered_only_with_a_key(signed_in, sheet, monkeypatch):
    assert signed_in.get("/api/me").json()["picture_ai"] is True
    monkeypatch.setattr(ai.settings, "gemini_api_key", "")
    assert signed_in.get("/api/me").json()["picture_ai"] is False and send(signed_in).status_code == 503 and sheet["sent"] == []


def test_a_busy_model_hands_over_to_the_next(signed_in, sheet, monkeypatch):
    real = ai.httpx.post
    def busy_first(url, json, headers, timeout):
        reply = real(url, json, headers, timeout)
        return httpx.Response(503) if len(sheet["sent"]) == 1 else reply
    monkeypatch.setattr(ai.httpx, "post", busy_first)
    assert len(send(signed_in).json()["exams"]) == 3
    assert [b["model"] for b in sheet["sent"]] == ["gemini-3.5-flash-lite", "gemini-3.6-flash"]


def test_a_refusal_is_not_retried(signed_in, sheet):
    sheet["status"] = 429
    assert send(signed_in).status_code == 503 and len(sheet["sent"]) == 1


def test_exact_venue_reaches_the_report(client, web):
    web["listing"] |= {"region": "offline", "address_with_country_logo": {"city": "Pune", "address": "COEP Technological University"}}
    d = check(client)
    assert d["facts"]["venue"]["value"] == "Pune (in person)"
    assert d["places"] == [{"name": "COEP Technological University, Pune", "exact": True, "where": "Unstop listing"}]
    assert "Where exactly" not in d["questions"]["message"] and "elsewhere" not in d


def test_only_a_city_is_worth_asking_about(client, web):
    web["listing"]["region"] = "offline"
    d = check(client)
    assert d["places"] == [{"name": "Pune", "exact": False, "where": "Unstop listing"}]
    assert "The venue is only given as Pune. Where exactly is it?" in d["questions"]["message"]


def test_online_event_has_no_place(client):
    d = check(client)
    assert d["places"] == [] and "Where exactly" not in d["questions"]["message"]
