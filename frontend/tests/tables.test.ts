import assert from "node:assert/strict";
import { test } from "node:test";
import { findInBoxes } from "../src/examDates.ts";
import { boxUp, flow, type Box, type Line, type Piece } from "../src/tables.ts";

const TODAY = "2026-12-28";
/** A table from rows of text. "^" joins the box above, as a merged cell does. */
function table(rows: string[][], width = 100, height = 20): Box[] {
  const out: Box[] = [], above: (Box | undefined)[] = [];
  rows.forEach((row, y) => row.forEach((text, x) => {
    if (text === "^") { above[x]!.y1 = (y + 1) * height; return; }
    above[x] = { text, x0: x * width, x1: (x + 1) * width, y0: y * height, y1: (y + 1) * height };
    if (text) out.push(above[x]!);
  }));
  return out;
}
const read = (pages: string[][][], scanned = false) => findInBoxes(pages.map(p => table(p)), TODAY, scanned).map(f => [f.title, f.start, f.group ?? ""].join(" | "));

test("text wrapped inside a box stays together, and neighbours stay apart", () => {
  const lines: Line[] = [0, 100, 200].map(x => ({ x0: x, x1: x, y0: 0, y1: 40 })).concat([0, 40].map(y => ({ x0: 0, x1: 200, y0: y, y1: y })));
  const piece = (text: string, x: number, y: number): Piece => ({ text, x, y, w: text.length * 5, h: 8 });
  const { boxes, loose } = boxUp([piece("Calculus for", 5, 10), piece("Engineers", 5, 25), piece("Law", 102, 10), piece("Outside", 300, 10)], lines);
  assert.deepEqual(boxes.map(b => b.text), ["Calculus for Engineers", "Law"]);
  assert.deepEqual(loose.map(p => p.text), ["Outside"]);
  assert.equal(flow([piece("Crypto-", 0, 0), piece("graphy", 0, 12)]), "Cryptography");
});

test("dates along the top, one row for each course", () => assert.deepEqual(
  read([[["Programme", "Sem", "17-12-2026 (Thursday)", "04-01-2027 (Monday)"], ["B.Tech", "I", "MS502L - Economics for Managers", "HS111L Soft Skills"], ["MCA", "III", "-", "CA222B Web Development-II"]]]),
  ["MS502L - Economics for Managers | 2026-12-17 | B.Tech · I", "HS111L Soft Skills | 2027-01-04 | B.Tech · I", "CA222B Web Development-II | 2027-01-04 | MCA · III"]));

test("the dates on top carry on to a page that doesn't repeat them", () => assert.deepEqual(
  read([[["Class", "05/01/2027", "07/01/2027"], ["A", "Physics", "Biology"]], [["B", "History", "Civics"]]]).filter(t => /History|Civics/.test(t)),
  ["History | 2027-01-05 | B", "Civics | 2027-01-07 | B"]));

test("a merged date covers its rows, and codes join their names", () => assert.deepEqual(
  read([[["Date", "Programme", "Course Code", "Course Title"], ["05/01/2027", "BCA", "CA101", "Operating Systems"], ["^", "MBA", "MS201", "Business Law"], ["07/01/2027", "BCA", "CA102", "Networks"]]]),
  ["CA101 Operating Systems | 2027-01-05 | BCA", "MS201 Business Law | 2027-01-05 | MBA", "CA102 Networks | 2027-01-07 | BCA"]));

test("one column for each branch", () => assert.deepEqual(
  read([[["Date", "CSE", "ECE"], ["05/01/2027", "Compilers", "Signals"], ["07/01/2027", "Holiday", "VLSI Design"]]]),
  ["Compilers | 2027-01-05 | CSE", "Signals | 2027-01-05 | ECE", "VLSI Design | 2027-01-07 | ECE"]));

test("two papers in one box are split at their codes", () => assert.deepEqual(
  read([[["Date", "Morning", "Evening"], ["05/01/2027", "CS301 Compilers CS302 Networks", "EC310 Signals"], ["07/01/2027", "CS303 Graphics", "Nil"]]]).map(t => t.split(" | ")[0]),
  ["CS301 Compilers", "CS302 Networks", "EC310 Signals", "CS303 Graphics"]));

test("codes stay with names when the headings are missing", () => assert.deepEqual(
  read([[["05/01/2027", "TCS-503", "Operating Systems"], ["07/01/2027", "TCS-502", "Database Systems"]]]).map(t => t.split(" | ")[0]),
  ["TCS-503 Operating Systems", "TCS-502 Database Systems"]));

test("a date the OCR missed is never borrowed", () => {
  const rows = [["Date", "Subject"], ["05/01/2027", "Physics"], ["O7/?1/2027", "Chemistry"], ["09/01/2027", "Biology"]];
  assert.deepEqual(read([rows], true).map(t => t.split(" | ").slice(0, 2)), [["Chemistry", ""], ["Physics", "2027-01-05"], ["Biology", "2027-01-09"]]);
});

test("a big timetable is not cut short", () => {
  const rows = [["Date", "Subject"], ...Array.from({ length: 250 }, (_, i) => [i < 200 ? "17/12/2026" : "11/01/2027", `Paper number ${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"abcdefghij"[Math.floor(i / 26)]}`])];
  assert.equal(read([rows]).filter(t => t.includes("2027-01-11")).length, 50);
});

test("headings the OCR ran together still count", () => assert.deepEqual(
  read([[["Date", "CourseCode", "CourseTitle"], ["05/01/2027", "TCS 601", "Compiler Design"], ["07/01/2027", "TCS 604", "Computer Networks"]]], true).map(t => t.split(" | ")[0]),
  ["TCS 601 Compiler Design", "TCS 604 Computer Networks"]));

test("no exam, a missing year, and a date that doesn't match its day", () => {
  const got = findInBoxes([table([["DATE", "DAY", "TIME", "CSE"], ["14-Dec-26", "Monday", "9:30 AM", "26MA101BSL Calculus for Engineers"], ["16-Dec-26", "Wednesday", "9:30 AM", "26PH103BSL Physics"],
    ["24-Dec-26", "Thursday", "9:30 AM", "NoExam"], ["26-Dec-", "Saturday", "9:30 AM", "26CE102PCP Cloud ERP"], ["28-Dec-26", "Sunday", "9:30 AM", "26CE109PCP Ethics"]])], TODAY, true);
  assert.deepEqual(got.map(g => [g.title, g.start]), [["26MA101BSL Calculus for Engineers", "2026-12-14"], ["26PH103BSL Physics", "2026-12-16"], ["26CE102PCP Cloud ERP", "2026-12-26"], ["26CE109PCP Ethics", "2026-12-28"]]);
  assert.match(got[3].note, /says Sunday, but this date is a Monday/);
  assert.equal(got[0].note, "");
});
