import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { Coverage, codeBefore, firstDifference } from "../src/coverage.ts";
import { TestRunner } from "../src/runner.ts";
import { temporaryFolder, writeFiles } from "./helpers.ts";

type Ranges = [start: number, end: number, count: number][];

/** Writes what Node would write for one process, each script with one function for every list of ranges. */
function coverageOf(t: TestContext, ...processes: Record<string, Ranges[]>[]): Coverage | undefined {
  const folder = temporaryFolder(t);
  const output = path.join(folder, "out");
  processes.forEach((scripts, index) => {
    const result = Object.entries(scripts).map(([file, functions]) => ({
      url: file.includes(":") ? file : pathToFileURL(path.join(output, file)).href,
      functions: functions.map((ranges) => ({
        ranges: ranges.map(([startOffset, endOffset, count]) => ({ startOffset, endOffset, count })),
      })),
    }));
    writeFiles(folder, { [`coverage/coverage-${index}.json`]: JSON.stringify({ result }) });
  });
  return Coverage.read(path.join(folder, "coverage"), output);
}

test("the smallest range around a place tells whether its code ran", (t) => {
  // The file, a method that ran with a block that did not, and a method that never ran
  const coverage = coverageOf(t, { "zcl_a.clas.mjs": [[[0, 100, 1]], [[10, 50, 3], [20, 30, 0]], [[60, 90, 0]]] })!;
  const ran = (offset: number) => coverage.ran("zcl_a.clas.mjs", offset, offset);
  assert.deepEqual([5, 10, 19, 20, 29, 30, 49, 50, 60, 89, 90].map(ran), [true, true, true, false, false, true, true, true, false, false, true]);
  // Past the end of what V8 saw, for example code that the mutant adds
  assert.equal(ran(100), true);
});

test("a change counts as not run only together with the code before it", (t) => {
  // A method that ran, with a range from 20 to 30 that did not: the right side of || or the code after a return
  const coverage = coverageOf(t, { "zcl_a.clas.mjs": [[[0, 100, 1]], [[10, 50, 3], [20, 30, 0]]] })!;
  const ran = (from: number, to: number) => coverage.ran("zcl_a.clas.mjs", from, to);
  // The first token of the range can decide whether the range runs, so the code before it decides
  assert.equal(ran(18, 20), true);
  // Later in the range the tests never got there
  assert.equal(ran(21, 23), false);
  assert.equal(ran(20, 29), false);
  // From inside the range to behind it
  assert.equal(ran(29, 30), true);
});

test("the code before a place is the last character that is not white space", () => {
  const code = "a.x() || b.x();\n  return 1;\n\tc();";
  assert.equal(code[codeBefore(code, code.indexOf("||"))], ")");
  assert.equal(code[codeBefore(code, code.indexOf("b.x"))], "|");
  assert.equal(code[codeBefore(code, code.indexOf("c();"))], ";");
  assert.equal(code[codeBefore(code, code.indexOf(".x"))], "a");
  assert.equal(codeBefore(code, 0), 0);
  assert.equal(codeBefore("  x", 2), 2);
});

test("V8 begins the range of a right side at its operator, which is why the code before a change counts", async (t) => {
  const folder = temporaryFolder(t);
  const code = ["function either(a, b) {", "  return a() || b();", "}", "either(() => true, () => false);"].join("\n");
  const runner = new TestRunner(path.join(folder, "out"), folder);
  runner.write([{ path: "index.mjs", code }]);
  const coverage = (await runner.coverage(10_000))!;
  const operator = code.indexOf("||");
  // The tests never ran the right side, and the operator alone looks as if they never ran it either
  assert.equal(coverage.ran("index.mjs", operator, operator), false);
  assert.equal(coverage.ran("index.mjs", codeBefore(code, operator), operator), true);
  // A change inside the right side is not run
  const right = code.indexOf("b()");
  assert.equal(coverage.ran("index.mjs", codeBefore(code, right), right), false);
});

test("a file with special characters in its name, or in a folder, is found by its path", (t) => {
  const coverage = coverageOf(t, { "#ui2#cl_json.clas.mjs": [[[0, 9, 0]]], "sub/zcl_b.clas.mjs": [[[0, 9, 1]]] })!;
  assert.equal(coverage.ran("#ui2#cl_json.clas.mjs", 1, 1), false);
  assert.equal(coverage.ran("sub/zcl_b.clas.mjs", 1, 1), true);
});

test("code counts as run if any process ran it, and nothing is known about a file that none loaded", (t) => {
  const coverage = coverageOf(t, { "zcl_a.clas.mjs": [[[0, 9, 0]]], "node:internal/x": [[[0, 9, 1]]] }, { "zcl_a.clas.mjs": [[[0, 9, 2]]] })!;
  assert.equal(coverage.ran("zcl_a.clas.mjs", 1, 1), true);
  assert.equal(coverage.ran("zcl_b.clas.mjs", 1, 1), undefined);
});

test("without usable files there is no coverage", (t) => {
  assert.equal(coverageOf(t), undefined);
  assert.equal(coverageOf(t, {}), undefined);
  const folder = temporaryFolder(t, { "coverage/coverage-1.json": "{ cut off" });
  assert.equal(Coverage.read(path.join(folder, "coverage"), folder), undefined);
});

test("the first difference of two texts", () => {
  assert.equal(firstDifference("abc", "abc"), undefined);
  assert.equal(firstDifference("abc", "abd"), 2);
  assert.equal(firstDifference("abc", "xbc"), 0);
  assert.equal(firstDifference("abc", "abcd"), 3);
  assert.equal(firstDifference("abcd", "abc"), 3);
});

test("a test run tells which code it ran, and leaves nothing behind", async (t) => {
  const folder = temporaryFolder(t);
  const code = ["function used() {", "  return 1;", "}", "function unused() {", "  return 2;", "}", "used();"].join("\n");
  const runner = new TestRunner(path.join(folder, "out"), folder);
  runner.write([{ path: "index.mjs", code }]);
  const coverage = (await runner.coverage(10_000))!;
  const ran = (text: string) => coverage.ran("index.mjs", code.indexOf(text), code.indexOf(text));
  assert.deepEqual([ran("return 1"), ran("return 2"), ran("used();")], [true, false, true]);
  assert.deepEqual(new Set(fs.readdirSync(path.join(folder, "out"))), new Set(["index.mjs", "node_modules"]));

  runner.write([{ path: "index.mjs", code: "process.exitCode = 1;" }]);
  assert.equal(await runner.coverage(10_000), undefined);
});
