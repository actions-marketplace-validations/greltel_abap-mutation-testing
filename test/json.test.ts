import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { JSON_VERSION, jsonReport, writeJsonReport } from "../src/report/json.ts";
import { mutant, report, temporaryFolder } from "./helpers.ts";

const MUTANTS = [
  mutant({ status: "killed", row: 1, reached: true }),
  mutant({ status: "timeout", row: 2, reached: true }),
  mutant({ status: "survived", row: 7, after: "IF a <= b.", reached: true }),
  mutant({ status: "survived", row: 9, endRow: 11, mutator: "branch removal", before: "WHEN OTHERS.", after: "(code inside removed)", reached: false }),
  mutant({ className: "zcl_b", status: "untestable", problem: "Not valid ABAP: x" }),
];

test("the JSON report has the score and every mutant, in a format with a version", () => {
  const json = jsonReport(report(MUTANTS, { tests: 12 }), 80);
  assert.deepEqual(
    { ...json, mutants: json.mutants.length },
    {
      version: 1,
      tool: JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "..", "package.json"), "utf8")).version,
      score: { percent: 50, noticed: 2, missed: 2, untestable: 1 },
      threshold: 80,
      tests: 12,
      stable: true,
      onlyChanges: false,
      mutants: 5,
    },
  );
  assert.equal(JSON_VERSION, 1);
  assert.deepEqual(json.mutants[3], {
    class: "zcl_a",
    file: "src/zcl_a.clas.abap",
    line: 9,
    endLine: 11,
    mutator: "branch removal",
    before: "WHEN OTHERS.",
    after: "(code inside removed)",
    status: "survived",
    runByTests: false,
  });
  assert.deepEqual(
    json.mutants.map(({ status, runByTests, problem }) => [status, runByTests, problem]),
    [
      ["killed", true, undefined],
      ["timeout", true, undefined],
      ["survived", true, undefined],
      ["survived", false, undefined],
      ["untestable", null, "Not valid ABAP: x"],
    ],
  );
});

test("the JSON report says null where nothing is known", () => {
  const nothing = jsonReport(report([], { tests: 0, onlyChanges: true }), undefined);
  assert.deepEqual([nothing.score.percent, nothing.threshold, nothing.onlyChanges, nothing.mutants], [null, null, true, []]);
  // Without knowing which code the tests run
  assert.equal(jsonReport(report([mutant({ status: "survived" })]), undefined).mutants[0]!.runByTests, null);
});

test("the percentage is rounded down to two decimals, like the score of the other reports", () => {
  const mutants = (noticed: number, missed: number) => [
    ...Array.from({ length: noticed }, () => mutant({ status: "killed" })),
    ...Array.from({ length: missed }, () => mutant({ status: "survived" })),
  ];
  const percent = (noticed: number, missed: number) => jsonReport(report(mutants(noticed, missed)), undefined).score.percent;
  assert.deepEqual([percent(2, 1), percent(29, 71), percent(1, 0), percent(0, 3), percent(3999, 1001)], [66.66, 29, 100, 0, 79.98]);
});

test("the JSON file is written with its folder, and can be read back", (t) => {
  const file = path.join(temporaryFolder(t), "reports", "mutation.json");
  writeJsonReport(file, report(MUTANTS), undefined);
  const text = fs.readFileSync(file, "utf8");
  assert.deepEqual(JSON.parse(text), jsonReport(report(MUTANTS), undefined));
  assert.match(text, /^\{\n  "version": 1,\n[^]*\}\n$/);
});
