import assert from "node:assert/strict";
import { test } from "node:test";
import { codesOf, fit, mend, vote, type Word } from "../src/ocrText.ts";
import { cells, type Line } from "../src/tables.ts";

const words = (text: string, sure = 50): Word[] => text.split(" ").map(t => ({ text: t, sure }));
const FORM = "99AA999AAA";

test("smudged subject words are mended, sure or unknown ones are left alone", () => {
  // Real misreadings of a tiny screenshot.
  for (const [seen, meant] of [["Cakules", "Calculus"], ["Physks", "Physics"], ["Engincers", "Engineers"], ["Programmmg", "Programming"], ["Reslizaation", "Realization"], ["Logi:", "Logic"], ["Clond", "Cloud"]])
    assert.equal(mend({ text: seen, sure: 40 }), meant);
  assert.equal(mend({ text: "Cakules", sure: 95 }), "Cakules");
  for (const t of ["Dehradun", "26IT103PCP", "Xylo", "SLOT", "(SECTION"]) assert.equal(mend({ text: t, sure: 20 }), t);
});

test("a code is lined up with the sheet's own pattern", () => {
  assert.equal(fit("26ITIOIESB", FORM)?.join(""), "26IT101ESB");
  assert.equal(fit("26PH10BSL", FORM)?.filter(Boolean).length, 9);
  assert.equal(fit("Engineering", FORM), null);
  assert.equal(fit("Communicat", FORM), null);
});

test("readings vote, word by word", () => {
  const boxes = [[words("26IT103PCP Web", 90)], [words("26AS101HSP Skills", 90)],
    [words("26MALOIBSL Cakules for Engiacers"), words("26M A101BSL Cakulas for Engineers"), words("26MA10IBSL Calculus for Engincers")]];
  const codes = codesOf(boxes);
  assert.equal(codes?.form, FORM);
  assert.equal(vote(boxes[2], codes), "26MA101BSL Calculus for Engineers");
  assert.equal(vote([words("U-Dec-26"), words("24-Dec-26"), words("24-Dec-26")], codes), "24-Dec-26");
  assert.equal(vote([words("No Exam", 93)], codes), "No Exam");
  assert.equal(vote([[], []], codes), "");
});

test("a row cut off at the edge of a screenshot is still a box", () => {
  const lines: Line[] = [...[0, 100, 200].map(x => ({ x0: x, x1: x, y0: 0, y1: 90 })), ...[0, 30, 60].map(y => ({ x0: 0, x1: 200, y0: y, y1: y }))];
  assert.equal(cells(lines).length, 6);
});
