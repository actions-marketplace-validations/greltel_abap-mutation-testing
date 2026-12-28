import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { MutantStatus, MutationReport } from "../engine.ts";
import { scoreOf } from "../score.ts";

/**
 * The version of the format, see "JSON report" in the README. New fields can come at any time.
 * It goes up only if a field goes away or changes its meaning.
 */
export const JSON_VERSION = 1;

/** The report for a program, for example an AI agent that reads the missed changes and proposes tests. */
export interface JsonReport {
  version: typeof JSON_VERSION;
  /** The version of abap-mutation that wrote the report. */
  tool: string;
  score: {
    /** 0 to 100, rounded down to two decimals. Null if no change could be tested. */
    percent: number | null;
    noticed: number;
    missed: number;
    untestable: number;
  };
  /** Null if none was set. */
  threshold: number | null;
  /** How many unit tests ran for each change. */
  tests: number;
  /** False if the unit tests failed at the end without any change, then the result can be wrong. */
  stable: boolean;
  /** True if only changed code was checked, and not the whole project. */
  onlyChanges: boolean;
  mutants: JsonMutant[];
}

export interface JsonMutant {
  /** The global class, also for a change in one of its local classes. */
  class: string;
  /** Relative to the project folder, with forward slashes. */
  file: string;
  line: number;
  /** The last line that the change touches. */
  endLine: number;
  mutator: string;
  /** The code without and with the change, each on one line. */
  before: string;
  after: string;
  status: MutantStatus;
  /** False if no unit test runs the changed code. Null if that is not known, as for an untestable change. */
  runByTests: boolean | null;
  /** Only for an untestable change: why. */
  problem?: string;
}

export function jsonReport(report: MutationReport, threshold: number | undefined): JsonReport {
  const { detected, survived, untestable, share } = scoreOf(report.mutants);
  return {
    version: JSON_VERSION,
    tool: toolVersion(),
    score: {
      // 0.29 * 100 is 28.999999999999996
      percent: share === undefined ? null : Math.floor(Number((share * 10_000).toFixed(6))) / 100,
      noticed: detected,
      missed: survived,
      untestable,
    },
    threshold: threshold ?? null,
    tests: report.tests,
    stable: report.stable,
    onlyChanges: report.onlyChanges,
    mutants: report.mutants.map((mutant) => ({
      class: mutant.className,
      file: mutant.file,
      line: mutant.row,
      endLine: mutant.endRow,
      mutator: mutant.mutator,
      before: mutant.before,
      after: mutant.after,
      status: mutant.status,
      runByTests: mutant.reached ?? null,
      ...(mutant.problem !== undefined && { problem: mutant.problem }),
    })),
  };
}

/** Writes the report, and creates the folder of the file if it is missing. */
export function writeJsonReport(file: string, report: MutationReport, threshold: number | undefined): void {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(jsonReport(report, threshold), undefined, 2)}\n`);
}

/** From package.json, which is two folders up from here in the repository and in the published package. */
function toolVersion(): string {
  return createRequire(import.meta.url)("../../package.json").version;
}
