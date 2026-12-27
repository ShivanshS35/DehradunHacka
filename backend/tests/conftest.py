import copy
import json
import os
import tempfile

# Set TEST_DATABASE_URL to run the same tests on an empty Postgres database.
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL") or "sqlite:///" + tempfile.mkdtemp() + "/test.db"
os.environ["CRON_SECRET"] = "test-secret"
os.environ["RECHECK_HOURS"] = "0"
os.environ["SMTP_HOST"] = ""
os.environ["GEMINI_API_KEY"] = ""

import pytest
from fastapi.testclient import TestClient

from app import db, fetch, main

LISTING = {
    "id": 1234567, "title": "CodeSprint", "organization_id": 9, "region": "online",
    "seo_url": "https://unstop.com/hackathons/codesprint-1234567",
    "organisation": {"id": 9, "name": "Sample Tech Club"},
    "details": "<p>Teams of 1-3 members.</p><p>Registration fee: ₹500 per team</p>",
    "regnRequirements": {"min_team_size": 2, "max_team_size": 4, "end_regn_dt": "2027-03-10T23:59:00+05:30"},
    "address_with_country_logo": {"city": "Pune"},
    "rounds": [
        {"details": [{"title": "Idea round", "start_date": "2027-02-01T00:00:00+05:30", "end_date": "2027-03-10T00:00:00+05:30"}]},
        {"details": [{"title": "Final", "start_date": "2027-03-13T09:00:00+05:30", "end_date": "2027-03-14T18:00:00+05:30"}]}],
}
PAST = [
    {"id": 1, "title": "CodeSprint 2025", "organization_id": 9, "end_date": "2025-03-01T00:00:00+05:30", "public_url": "hackathons/x-1"},
    {"id": 2, "title": "Someone else's", "organization_id": 10, "end_date": "2025-03-01T00:00:00+05:30", "public_url": "hackathons/x-2"},
    {"id": 3, "title": "Still running", "organization_id": 9, "end_date": "2099-03-01T00:00:00+05:30", "public_url": "hackathons/x-3"},
]


@pytest.fixture
def web(monkeypatch):
    """A pretend web: tests change web['listing'] or web['pages'][url]."""
    state = {"listing": copy.deepcopy(LISTING), "pages": {}, "reads": 0}

    def read(url):
        state["reads"] += 1
        if "/search-result" in url:
            body = {"data": {"data": PAST}}
        elif "/api/public/competition/" in url:
            body = {"data": {"competition": state["listing"]}}
        elif url in state["pages"]:
            return fetch.Page(url, 200, state["pages"][url].encode(), "text/html; charset=utf-8")
        else:
            raise fetch.FetchError("That page doesn't exist any more.")
        return fetch.Page(url, 200, json.dumps(body).encode(), "application/json")

    monkeypatch.setattr(fetch, "read", read)
    return state


@pytest.fixture
def client(web):
    db.Base.metadata.drop_all(db.engine)
    with TestClient(main.app, headers={"x-hackcheck": "1"}) as c:
        yield c


@pytest.fixture
def signed_in(client):
    assert client.post("/api/signup", json={"email": "a@example.com", "password": "long enough"}).status_code == 200
    return client
