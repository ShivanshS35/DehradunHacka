import json

import pytest
from fastapi.testclient import TestClient

from app import analysis, fetch, main, service
from app.config import Settings
from app.db import Event, SessionLocal
from app.readers import text_facts

URL = "https://unstop.com/hackathons/codesprint-1234567"


def check(client, **extra):
    r = client.post("/api/check", json={"url": URL, **extra})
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
