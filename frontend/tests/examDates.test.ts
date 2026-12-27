import assert from "node:assert/strict";
import { test } from "node:test";
import { findExams, textRows } from "../src/examDates.ts";

const read = (text: string) => findExams(textRows(text), "2026-12-27").map(f => `${f.title} ${f.start}${f.end === f.start ? "" : ".." + f.end}`);
const cases: [string, string, string[]][] = [
  ["a table with a header", "S.No\tDate\tDay\tSubject Code\tSubject\tTime\n1\t14/03/2027\tSunday\tCS301\tOperating Systems\t10:00 AM - 1:00 PM\n2\t16/03/2027\tTuesday\tMA201\tMathematics III\t10:00 AM",
    ["Operating Systems 2027-03-14", "Mathematics III 2027-03-16"]],
  ["plain lines", "Maths - 14 March 2027\n15th April 2027: Physics (Theory)\nMay 3, 2027 Chemistry 9 am to 12 pm", ["Maths 2027-03-14", "Physics (Theory) 2027-04-15", "Chemistry 2027-05-03"]],
  ["a note below the table", "Date\tSubject\tTime\n10/05/2027\tAlgebra\t10 AM\nNote: Last date for clearing dues is 05/05/2027.", ["Algebra 2027-05-10"]],
  ["ranges", "Practicals 14-16 March 2027\nViva 20/03/2027 to 22/03/2027\nProject March 25 - 27, 2027", ["Practicals 2027-03-14..2027-03-16", "Viva 2027-03-20..2027-03-22", "Project 2027-03-25..2027-03-27"]],
  ["the year only in the heading", "END SEMESTER EXAMINATION, MAY 2027\nDBMS  10 May\nComputer Networks   12-May", ["DBMS 2027-05-10", "Computer Networks 2027-05-12"]],
  ["dates about other things", "Date of Birth: 04/05/2006\nDated: 12/01/2027\nLast date for fee submission 20/02/2027\nResult on 30/06/2027\nEnglish 05/03/2027", ["English 2027-03-05"]],
  ["month first when the file proves it", "History,x,03/14/2027\nCivics,x,04/02/2027", ["History 2027-03-14", "Civics 2027-04-02"]],
  ["day first by default", "History 04/03/2027", ["History 2027-03-04"]],
  ["two-digit years and dots", "Biology 05.03.27\nZoology 07-Mar-27", ["Biology 2027-03-05", "Zoology 2027-03-07"]],
  ["one date over several papers", "Date\tSubject\tRoom\n10/03/2027\tThermodynamics\tA1\n\tFluid Mechanics\tA2\n12/03/2027\tMachine Design\tA1",
    ["Thermodynamics 2027-03-10"]],
  ["dates across the top", "Branch\t10/03/2027\t12/03/2027\t14/03/2027\nCSE\tCompilers\tAI\tNetworks", ["Compilers 2027-03-10", "AI 2027-03-12", "Networks 2027-03-14"]],
  ["subject under its date", "14 March 2027\nMathematics\n16 March 2027\nPhysics", ["Mathematics 2027-03-14", "Physics 2027-03-16"]],
  ["quoted commas", 'Date,Subject,Time\n2027-03-14,"Data Structures, Lab",10:00\n2027-03-16,Ethics,10:00', ["Data Structures, Lab 2027-03-14", "Ethics 2027-03-16"]],
  ["times and room numbers are not dates", "Room 12-14 opens 9.30 to 10.30\nCall 98765-43210\nSection 3.2.1", []],
  ["impossible dates", "Maths 31/02/2027\nArt 45/13/2027", []],
  ["exams long past", "Maths 14/03/2019", []],
  ["only a code", "CS-301  14/03/2027", ["CS-301 2027-03-14"]],
  ["nothing useful", "Hello there\nThis is my essay about rivers.", []],
];
for (const [name, text, want] of cases) test(name, () => {
  const got = read(text);
  if (name === "one date over several papers") assert.ok(got.includes("Thermodynamics 2027-03-10") && got.includes("Machine Design 2027-03-12"), got.join("; "));
  else assert.deepEqual(got, want);
});
test("a guessed year is pointed out", () => {
  const [a] = findExams(textRows("Maths 14 March"), "2026-12-27");
  assert.equal(a.start, "2027-03-14");
  assert.match(a.note, /year/);
});
test("a merged date cell carries down", () => {
  const cell = (text: string, x: number) => ({ text, x });
  const got = findExams([[cell("Date", 0), cell("Subject", 100), cell("Room", 200)], [cell("10/03/2027", 0), cell("Thermodynamics", 100), cell("A1", 200)],
    [cell("Fluid Mechanics", 100), cell("A2", 200)]], "2026-12-27");
  assert.deepEqual(got.map(g => [g.title, g.start]), [["Thermodynamics", "2027-03-10"], ["Fluid Mechanics", "2027-03-10"]]);
});
test("a date the OCR missed is left empty, never borrowed", () => {
  const cell = (text: string, x: number) => ({ text, x });
  const got = findExams([[cell("Date", 0), cell("Subject", 100), cell("Room", 200)], [cell("10/03/2027", 0), cell("Thermodynamics", 100), cell("A1", 200)],
    [cell("Fluid Mechanics", 100), cell("A2", 200)], [cell("1Z/O3/2027", 0), cell("Machine Design", 100), cell("A1", 200)]], "2026-12-27", true);
  assert.deepEqual(got.map(g => [g.title, g.start]), [["Fluid Mechanics", ""], ["Machine Design", ""], ["Thermodynamics", "2027-03-10"]]);
});
