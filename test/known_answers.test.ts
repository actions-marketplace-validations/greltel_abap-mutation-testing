import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { type MutantResult, runMutationTesting } from "../src/engine.ts";
import { allMutators } from "../src/mutators/index.ts";
import { EMPTIED, REMOVED } from "../src/mutators/mutator.ts";
import { fixture, LIBRARY_CACHE } from "./helpers.ts";

const FOLDER = fixture("known-answers");

/**
 * The answers stand next to the code, for example `result = a + b. " => [- killed] [removed killed]`.
 * A statement that loses the code inside it has `[emptied killed]`, and a token that goes `[no NOT killed]`.
 * `not run` instead of `survived` means that no unit test runs the code.
 */
function expectedAnswers(): string[] {
  const files = fs.readdirSync(path.join(FOLDER, "src")).filter((file) => /\.clas\.(locals_imp\.)?abap$/.test(file));
  return files.flatMap((file) =>
    fs
      .readFileSync(path.join(FOLDER, "src", file), "utf8")
      .split("\n")
      .flatMap((line, index) => {
        const answers = / " => (.*)$/.exec(line)?.[1] ?? "";
        return [...answers.matchAll(/\[(.+?)\]/g)].map(([, answer]) => `src/${file}:${index + 1} ${answer}`);
      }),
  );
}

function answer({ file, row, original, replacement, after, status, reached }: MutantResult): string {
  const whole = after === REMOVED ? "removed" : after === EMPTIED ? "emptied" : undefined;
  const change = replacement === "" ? `no ${original.trim()}` : replacement;
  return `${file}:${row} ${whole ?? change} ${status === "survived" && reached === false ? "not run" : status}`;
}

test("every mutant of the fixture with known answers gets its answer, and there are no others", async () => {
  // Also the mutants in code that no test runs, to see that they really survive. npm run compare shows it without this
  const { mutants } = await runMutationTesting(FOLDER, { cacheFolder: LIBRARY_CACHE, runUnreached: true });
  assert.deepEqual(mutants.map(answer).sort(), expectedAnswers().sort());
  assert.deepEqual(mutants.filter(({ status, reached }) => reached === false && status !== "survived"), []);
  assert.ok(mutants.every(({ status, reached }) => (reached === undefined) === (status === "untestable")));

  // The fixture is only worth something if it covers all mutators, with both answers
  const covered = new Set(mutants.map(({ mutator, status }) => `${mutator}: ${status}`));
  for (const { name } of allMutators) {
    assert.ok(covered.has(`${name}: killed`), `${name} has no killed mutant`);
    assert.ok(covered.has(`${name}: survived`) || name === "boolean", `${name} has no surviving mutant`);
  }
});
