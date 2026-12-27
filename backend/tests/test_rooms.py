import pytest
from fastapi.testclient import TestClient

from app import main, rooms, service
from app.db import Event, Member, Message, Room, RoomEvent, SessionLocal, Vote

URL = "https://unstop.com/hackathons/codesprint-1234567"


@pytest.fixture
def people(client):
    """Four students, each in their own browser."""
    made = []
    for who in ("asha", "bilal", "chen", "dev"):
        c = TestClient(main.app, headers={"x-hackcheck": "1"})
        assert c.post("/api/signup", json={"email": f"{who}@example.com", "password": "long enough"}).status_code == 200
        made.append(c)
    return made


@pytest.fixture
def team(people):
    """Asha runs a room that Bilal has joined. Chen and Dev are outside it."""
    a, b, c, d = people
    room = a.post("/api/rooms", json={"name": "Squirtle", "display_name": "Asha"}).json()["id"]
    code = a.get(f"/api/rooms/{room}").json()["code"]
    assert b.post(f"/api/join/{code}", json={"display_name": "Bilal"}).json() == {"id": room}
    return a, b, c, d, room, code


def look(c, room):
    r = c.get(f"/api/rooms/{room}")
    assert r.status_code == 200, r.text
    return r.json()


def add(c, room):
    r = c.post(f"/api/rooms/{room}/events", json={"url": URL})
    assert r.status_code == 200, r.text
    return look(c, room)["events"][0]["id"]


def test_create_join_and_list(team):
    a, b, c, _, room, code = team
    seen = look(b, room)
    assert [(m["name"], m["owner"]) for m in seen["members"]] == [("Asha", True), ("Bilal", False)] and not seen["owner"]
    assert c.get(f"/api/join/{code}").json() == {"id": room, "name": "Squirtle", "members": 2, "joined": False}
    assert b.post(f"/api/join/{code}", json={"display_name": "Again"}).json() == {"id": room}
    assert len(look(a, room)["members"]) == 2 and [r["name"] for r in b.get("/api/rooms").json()] == ["Squirtle"]


def test_emails_and_exam_names_never_leave(team):
    a, b, _, _, room, _ = team
    b.post("/api/exams", json={"title": "Secret Physics", "start": "2027-03-13"})
    b.put(f"/api/rooms/{room}/me", json={"share_busy": True})
    add(a, room)
    text = a.get(f"/api/rooms/{room}").text
    assert "@example.com" not in text and "Secret" not in text and "busy" in text


def test_outsiders_can_do_nothing(team):
    a, b, c, _, room, _ = team
    item = add(a, room)
    note = a.post(f"/api/rooms/{room}/messages", json={"text": "hi"}).json()["id"]
    bilal = look(b, room)["me"]
    tries = [("GET", "", None), ("DELETE", "", None), ("POST", "/code", None), ("PUT", "/me", {"share_busy": True}), ("PUT", "/read", {"to": 9}),
             ("DELETE", f"/members/{bilal}", None), ("POST", "/events", {"url": URL}), ("DELETE", f"/events/{item}", None),
             ("PUT", f"/events/{item}/vote", {"choice": "in"}), ("POST", "/messages", {"text": "x"}), ("DELETE", f"/messages/{note}", None)]
    for method, path, body in tries:
        assert c.request(method, f"/api/rooms/{room}{path}", json=body).status_code == 404, path
        assert TestClient(main.app, headers={"x-hackcheck": "1"}).request(method, f"/api/rooms/{room}{path}", json=body).status_code == 401, path
    assert c.get("/api/rooms").json() == [] and len(look(a, room)["events"]) == 1


def test_one_room_cannot_reach_into_another(team):
    a, _, c, _, room, _ = team
    item = add(a, room)
    note = a.post(f"/api/rooms/{room}/messages", json={"text": "hi"}).json()["id"]
    other = c.post("/api/rooms", json={"name": "Mine", "display_name": "Chen"}).json()["id"]
    asha = look(a, room)["me"]
    for method, path, body in [("PUT", f"/events/{item}/vote", {"choice": "cant"}), ("DELETE", f"/events/{item}", None), ("DELETE", f"/messages/{note}", None),
                               ("DELETE", f"/members/{asha}", None), ("POST", "/messages", {"text": "x", "about": item})]:
        assert c.request(method, f"/api/rooms/{other}{path}", json=body).status_code == 404, path
    assert look(a, room)["events"][0]["votes"] == {} and len(look(a, room)["messages"]) == 1


def test_only_the_owner_runs_the_room(team):
    a, b, _, _, room, _ = team
    item, asha = add(a, room), look(a, room)["me"]
    note = a.post(f"/api/rooms/{room}/messages", json={"text": "hi"}).json()["id"]
    for method, path in [("DELETE", ""), ("POST", "/code"), ("DELETE", f"/members/{asha}"), ("DELETE", f"/events/{item}"), ("DELETE", f"/messages/{note}")]:
        assert b.request(method, f"/api/rooms/{room}{path}").status_code == 403, path
    theirs = b.post(f"/api/rooms/{room}/messages", json={"text": "rude"}).json()["id"]
    assert a.delete(f"/api/rooms/{room}/messages/{theirs}").status_code == 200


def test_removed_people_lose_access_and_the_old_link(team):
    a, b, _, _, room, code = team
    item = add(a, room)
    b.put(f"/api/rooms/{room}/events/{item}/vote", json={"choice": "in"})
    b.post(f"/api/rooms/{room}/messages", json={"text": "bye"})
    assert a.delete(f"/api/rooms/{room}/members/{look(b, room)['me']}").status_code == 200
    assert b.get(f"/api/rooms/{room}").status_code == 404
    assert b.post(f"/api/join/{code}", json={"display_name": "Bilal"}).status_code == 404
    seen = look(a, room)
    assert seen["messages"] == [] and seen["events"][0]["votes"] == {} and seen["code"] != code


def test_new_link_replaces_the_old_one(team):
    a, _, c, _, room, code = team
    new = a.post(f"/api/rooms/{room}/code").json()["code"]
    assert c.get(f"/api/join/{code}").status_code == 404 and c.get(f"/api/join/{new}").status_code == 200


def test_votes_change_and_clear(team):
    a, b, _, _, room, _ = team
    item = add(a, room)
    path = f"/api/rooms/{room}/events/{item}/vote"
    a.put(path, json={"choice": "in"}), b.put(path, json={"choice": "maybe"}), b.put(path, json={"choice": "cant"})
    seen = look(a, room)
    assert sorted(seen["events"][0]["votes"].values()) == ["cant", "in"]
    b.put(path, json={"choice": None})
    assert list(look(a, room)["events"][0]["votes"].values()) == ["in"]
    assert b.put(path, json={"choice": "yes!"}).status_code == 422


def test_busy_is_shared_only_when_turned_on(team):
    a, b, _, _, room, _ = team
    add(a, room)
    b.post("/api/exams", json={"title": "Physics", "start": "2027-03-14"})
    a.post("/api/exams", json={"title": "Maths", "start": "2027-04-14"})
    mine, theirs = str(look(a, room)["me"]), str(look(b, room)["me"])
    around = lambda: look(a, room)["events"][0]["around"]
    assert around() == {}
    b.put(f"/api/rooms/{room}/me", json={"share_busy": True})
    assert around() == {theirs: "busy"}
    a.put(f"/api/rooms/{room}/me", json={"share_busy": True})
    assert around() == {theirs: "busy", mine: "free"}
    b.put(f"/api/rooms/{room}/me", json={"share_busy": False})
    assert around() == {mine: "free"}


def test_no_exams_is_not_called_free(team):
    a, _, _, _, room, _ = team
    add(a, room)
    a.put(f"/api/rooms/{room}/me", json={"share_busy": True})
    assert list(look(a, room)["events"][0]["around"].values()) == ["no exams"]


def test_messages_and_unread(team):
    a, b, _, _, room, _ = team
    item = add(a, room)
    a.post(f"/api/rooms/{room}/messages", json={"text": "  In?\n\nSay by Friday\u202e  "})
    last = a.post(f"/api/rooms/{room}/messages", json={"text": "Fee?", "about": item}).json()["id"]
    assert [(m["text"], m["about"]) for m in look(b, room)["messages"]] == [("In?\n\nSay by Friday", None), ("Fee?", item)]
    unread = lambda c: c.get("/api/rooms").json()[0]["unread"]
    assert (unread(a), unread(b)) == (0, 2)
    b.put(f"/api/rooms/{room}/read", json={"to": 10**9})
    assert unread(b) == 0
    a.post(f"/api/rooms/{room}/messages", json={"text": "one more"})
    assert unread(b) == 1 and last
    for bad in ("", "   \n ", "x" * 501):
        assert a.post(f"/api/rooms/{room}/messages", json={"text": bad}).status_code == 422


def test_names_are_plain_and_not_copied(team):
    a, _, c, _, room, code = team
    assert c.post(f"/api/join/{code}", json={"display_name": " aSHA "}).status_code == 409
    assert c.post(f"/api/join/{code}", json={"display_name": "\u200b \u202e"}).status_code == 422
    assert c.post(f"/api/join/{code}", json={"display_name": "Ch\u202een\n2"}).status_code == 200
    assert look(a, room)["members"][-1]["name"] == "Ch en 2"


def test_leaving_passes_the_room_on(team):
    a, b, _, _, room, _ = team
    a.delete(f"/api/rooms/{room}/members/{look(a, room)['me']}")
    assert look(b, room)["owner"] and a.get(f"/api/rooms/{room}").status_code == 404
    b.delete(f"/api/rooms/{room}/members/{look(b, room)['me']}")
    with SessionLocal() as db:
        assert db.get(Room, room) is None


def test_deleting_an_account_leaves_nothing_behind(team):
    a, b, _, _, room, _ = team
    item = add(a, room)
    a.put(f"/api/rooms/{room}/events/{item}/vote", json={"choice": "in"})
    a.post(f"/api/rooms/{room}/messages", json={"text": "mine"})
    assert a.request("DELETE", "/api/me", json={"email": "asha@example.com", "password": "long enough"}).status_code == 200
    seen = look(b, room)
    assert seen["owner"] and len(seen["members"]) == 1 and seen["messages"] == [] and seen["events"][0]["votes"] == {} and seen["events"][0]["added_by"] is None


def test_deleting_a_room_clears_everything_in_it(team):
    a, b, _, _, room, _ = team
    item = add(a, room)
    b.put(f"/api/rooms/{room}/events/{item}/vote", json={"choice": "in"})
    b.post(f"/api/rooms/{room}/messages", json={"text": "x", "about": item})
    assert a.delete(f"/api/rooms/{room}").status_code == 200
    with SessionLocal() as db:
        assert [db.query(t).count() for t in (Room, Member, RoomEvent, Vote, Message)] == [0] * 5 and db.query(Event).count() == 1


def test_limits(team, monkeypatch):
    a, _, c, d, room, code = team
    add(a, room)
    assert a.post(f"/api/rooms/{room}/events", json={"url": URL}).status_code == 409
    monkeypatch.setattr(rooms, "MOST_EVENTS", 1)
    assert a.post(f"/api/rooms/{room}/events", json={"url": URL}).status_code == 400
    monkeypatch.setattr(rooms, "MOST_MEMBERS", 3)
    assert c.post(f"/api/join/{code}", json={"display_name": "Chen"}).status_code == 200
    assert d.post(f"/api/join/{code}", json={"display_name": "Dev"}).status_code == 400
    monkeypatch.setattr(rooms, "MOST_ROOMS", 1)
    assert a.post("/api/rooms", json={"name": "Two", "display_name": "A"}).status_code == 400
    assert len(a.get("/api/rooms").json()) == 1
    monkeypatch.setattr(rooms, "KEPT_MESSAGES", 3)
    for n in range(6):
        a.post(f"/api/rooms/{room}/messages", json={"text": str(n)})
    assert [m["text"] for m in look(a, room)["messages"]] == ["3", "4", "5"]


def test_bad_links_and_reports(team):
    a, _, _, _, room, _ = team
    assert a.post(f"/api/rooms/{room}/events", json={"url": "  "}).status_code == 422
    assert a.post(f"/api/rooms/{room}/events", json={"url": "https://nothing.example.org/"}).status_code == 422
    assert a.post(f"/api/rooms/{room}/events", json={"event_id": 999}).status_code == 404


def test_the_whole_team_hears_about_changes(team, web):
    a, b, _, _, room, _ = team
    event_id = add(a, room) and look(a, room)["events"][0]["event_id"]
    a.put(f"/api/saved/{event_id}")      # also tracking it herself: still one alert
    web["listing"]["regnRequirements"]["end_regn_dt"] = "2027-03-05T23:59:00+05:30"
    with SessionLocal() as db:
        assert service.recheck_saved(db)["changed"] == 1
    assert [len(c.get("/api/alerts").json()) for c in (a, b)] == [1, 1]
