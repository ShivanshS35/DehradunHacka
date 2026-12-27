import assert from "node:assert/strict";
import { test } from "node:test";
import { balance } from "../src/lib/balance.ts";

const names = (heights: Record<string, number>) => balance(Object.entries(heights).map(([name, height]) => ({ name, height }))).map(side => side.map(c => c.name).join(" "));
test("columns come out level, in the usual order", () => {
  assert.deepEqual(names({ record: 150, changes: 160, community: 200, sources: 300, questions: 420 }), ["record changes sources", "community questions"]);
  assert.deepEqual(names({ record: 500, changes: 160, community: 200, sources: 300, questions: 150 }), ["record questions", "changes community sources"]);
  assert.deepEqual(names({ record: 100 }), ["record", ""]);
  assert.deepEqual(names({}), ["", ""]);
});
