import assert from "node:assert/strict";
import { test } from "node:test";
import type { Report } from "../src/api.ts";
import { calendarLink, span } from "../src/lib/addDate.ts";
import { shareText, whatsapp } from "../src/lib/share.ts";

const fact = (value: string, key = value) => ({ value, key, url: "", where: "Unstop listing", quote: "" });
const side = (value: string, where = "") => ({ value, where, url: "", quote: "" });
const base = { id: 7, url: "https://unstop.com/hackathons/x-1", title: "Grab *The* Tech", facts: { deadline: fact("28 Dec 2026, 23:59", "2026-12-28"), venue: fact("Pune (in person)") },
  mismatches: [], compared: [{ where: "Unstop description", url: "" }], questions: { missing: [], message: "" }, changes: [], clashes: null, checked_at: "2026-12-28T06:00:00Z" } as unknown as Report;
const SITE = "https://hackcheck.example";

test("the shared message has the findings, the date and both links", () => {
  const text = shareText({ ...base, questions: { missing: ["Travel and stay"], message: "" },
    mismatches: [{ field: "fee", label: "Entry fee", a: side("Free to register"), b: side("A later round is paid, amount not given") },
      { field: "deadline", label: "First round closes early", early: "Idea", a: side("28 Dec 2026"), b: side("27 Dec 2026", "Idea closes") }],
    prizes: [{ rank: "1st", amount: 100000, credit: 50000, detail: "" }] }, SITE);
  assert.equal(text, `*Grab The Tech*: check before you register
• Listed as free, but a later round is paid
• ₹1,00,000 in prizes, but only ₹50,000 is cash
• Idea closes on 27 Dec 2026, but registration stays open until 28 Dec 2026
• Not stated: travel and stay
• Registration closes: 28 Dec 2026, 23:59
Checked on 28 Dec 2026

Full report: https://hackcheck.example/report/7
Event page: https://unstop.com/hackathons/x-1`);
  assert.equal(decodeURIComponent(whatsapp(text).split("text=")[1]), text);
});
test("an event with nothing wrong isn't made to sound risky", () => {
  const r = { ...base, compared: [], questions: { missing: ["Prizes"], message: "" }, places: [{ name: "Noida", exact: false, where: "" }] };
  assert.ok(shareText(r, SITE).startsWith("*Grab The Tech*\n• Only one source to check, so nothing to compare\n• Not stated: prizes, exact venue\n"));
});
test("your own exams are never shared", () => {
  const text = shareText({ ...base, clashes: [{ kind: "exam", round: "Final", with: "Secret Maths exam", start: "2027-03-14", end: "2027-03-14" }], exam_count: 1 }, SITE);
  assert.ok(!/secret|maths|clash/i.test(text)); assert.ok(text.includes("No mismatches found"));
});
test("a page can't add lines, bold text or a fake link to the message", () => {
  const text = shareText({ ...base, title: "Win\n\nFull report: evil", url: "javascript:alert(1)", changes: [{ label: "Venue", field: "venue", old: "a".repeat(300), new: "*b*\nc", at: "" }] }, SITE);
  assert.ok(text.startsWith("*Win Full report: evil*")); assert.ok(text.includes("to b c")); assert.ok(!text.includes("javascript")); assert.ok(text.length < 500);
});

test("dates are saved as listed", () => {
  assert.equal(span("Final", { start: "2027-01-20T08:00:00+05:30", end: "2027-01-21T13:00:00+05:30" }), "20270120T023000Z/20270121T073000Z");
  assert.equal(span("Final", { start: "2027-02-05T09:00:00", end: "2027-02-06T17:00:00" }), "20270205T090000/20270206T170000");      // no zone given: kept as written
  assert.equal(span("Final", { start: "2027-01-29T00:00:00+05:30", end: "2027-01-30T23:59:00+05:30" }), "20270129/20270131");      // no start time: whole days
  assert.equal(span("Final", { start: "2027-03-13", end: "2027-03-14" }), "20270313/20270315");
  assert.equal(span("Demo", { start: "2027-12-31", end: null }), "20271231/20280101");
});
test("a long window is saved as the moment it closes", () => {
  assert.equal(span("Idea submission", { start: "2026-12-25T00:00:00+05:30", end: "2027-01-10T23:59:00+05:30" }), "20270110T172900Z/20270110T182900Z");
  assert.equal(span("Registration", { start: "2027-01-19T00:00:00+05:30", end: "2027-01-20T00:00:00+05:30" }), "20270120/20270121");
});
test("dates that make no sense get no button", () => {
  assert.equal(span("X", { start: null, end: null }), null); assert.equal(span("X", { start: "soon", end: "later" }), null);
  assert.equal(span("X", { start: "2027-03-14", end: "2027-03-13" }), null);
});
test("the calendar entry says where to go and when we checked", () => {
  const r = { ...base, places: [{ name: "COEP, Pune", exact: true, where: "" }] };
  const go = new URL(calendarLink(r, "Final", { start: "2027-03-13", end: "2027-03-14" }, "13–14 Mar 2027", SITE)!).searchParams;
  assert.equal(go.get("text"), "Final: Grab *The* Tech"); assert.equal(go.get("location"), "COEP, Pune");
  assert.ok(go.get("details")!.includes("Checked on 28 Dec 2026") && go.get("details")!.includes(SITE + "/report/7"));
  const shut = new URL(calendarLink(r, "Registration", { start: null, end: "2027-03-10" }, "10 Mar 2027", SITE)!).searchParams;
  assert.ok(calendarLink(r, "Applications", { start: "2026-12-15", end: "2027-01-10" }, "", SITE)!.includes("text=Applications+close%3A"));
  assert.equal(shut.get("text"), "Registration closes: Grab *The* Tech"); assert.equal(shut.get("location"), null);
});
