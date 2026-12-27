import assert from "node:assert/strict";
import { test } from "node:test";
import { comingUp, inviteCode, links, pause, standing, type RoomItem, type RoomMember } from "../src/lib/rooms.ts";

const team = [1, 2, 3].map(id => ({ id, name: "P" + id, owner: id === 1, share_busy: true })) as RoomMember[];
const item = (x: Partial<RoomItem>) => ({ id: 1, event_id: 1, title: "Sprint", deadline: "2027-03-10", days: [["Final", "2027-03-13", "2027-03-14"]], votes: {}, around: {}, ...x }) as RoomItem;
const say = (x: Partial<RoomItem>, who = team, day = "2027-01-01") => standing(item(x), who, day)?.text;

test("says where the team stands, and never overclaims", () => {
  assert.equal(say({}), undefined);
  assert.equal(say({ votes: { 1: "in", 2: "in", 3: "in" } }), "Everyone’s in");
  assert.equal(say({ votes: { 1: "in", 2: "in", 3: "in" }, around: { 2: "busy" } }), "Everyone’s in, but someone’s busy");
  assert.equal(say({ votes: { 1: "in", 2: "in" } }), "Waiting for 1");
  assert.equal(say({ votes: { 1: "in", 2: "cant" } }), "1 can’t go");
  assert.equal(say({ around: { 1: "free", 2: "free", 3: "free" } }), "Everyone’s free");
  assert.equal(say({ around: { 1: "free", 2: "free" } }), undefined);                    // one hasn't shared
  assert.equal(say({ around: { 1: "free", 2: "free", 3: "no exams" } }), undefined);     // one hasn't added exams
  assert.equal(say({ votes: { 1: "in" } }, team.slice(0, 1)), undefined);                // alone isn't "everyone"
  assert.equal(say({ votes: { 1: "in", 2: "in", 3: "in" } }, team, "2027-03-11"), "Registration closed");
});
test("dates ahead, soonest first", () => {
  const all = [item({}), item({ title: "Early", deadline: "2027-02-01", days: [] })];
  assert.deepEqual(comingUp(all, "2027-01-01").map(d => d.title + " " + d.what), ["Early Registration closes", "Sprint Registration closes", "Sprint Final"]);
  assert.deepEqual(comingUp(all, "2027-03-14").map(d => d.what), ["Final"]);
  assert.deepEqual(comingUp(all, "2027-03-15"), []);
});
test("only web links can be pressed", () => {
  const found = (t: string) => links(t).filter(x => x.link).map(x => x.part);
  assert.deepEqual(found("see https://unstop.com/a?b=1. ok (http://x.co/y)"), ["https://unstop.com/a?b=1", "http://x.co/y"]);
  assert.deepEqual(found("javascript:alert(1) data:text/html,x <b>hi</b>"), []);
  assert.equal(links("a https://x.co/y b").map(x => x.part).join(""), "a https://x.co/y b");
});
test("reads an invite from a link or a code", () => {
  assert.equal(inviteCode(" https://hackcheck.app/join/AbC-12_xyz456789/ "), "AbC-12_xyz456789");
  assert.equal(inviteCode("AbC-12_xyz456789"), "AbC-12_xyz456789");
  assert.equal(inviteCode("https://unstop.com/x"), ""); assert.equal(inviteCode("hi"), "");
});
test("a quiet room asks less often, then stops", () => assert.deepEqual([0, 119_999, 120_000, 899_999, 900_000].map(pause), [5000, 5000, 30_000, 30_000, 0]));
