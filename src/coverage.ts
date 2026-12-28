import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

interface Range {
  startOffset: number;
  endOffset: number;
  count: number;
}

/** What Node writes into the folder of NODE_V8_COVERAGE, one file for each process. */
interface CoverageFile {
  result?: { url: string; functions: { ranges: Range[] }[] }[];
}

/** Which code of the generated files ran in a test run, as V8 counted it. No source maps are needed. */
export class Coverage {
  /** By the path of a generated file, the ranges of every process that loaded it. */
  private readonly files: ReadonlyMap<string, Range[][]>;

  private constructor(files: ReadonlyMap<string, Range[][]>) {
    this.files = files;
  }

  /**
   * Reads what a test run left in the folder. The paths of the files are relative to the output folder.
   * Undefined if nothing usable is there, then every mutant simply runs.
   */
  static read(coverageFolder: string, outputFolder: string): Coverage | undefined {
    const files = new Map<string, Range[][]>();
    try {
      for (const name of fs.readdirSync(coverageFolder)) {
        const { result = [] }: CoverageFile = JSON.parse(fs.readFileSync(path.join(coverageFolder, name), "utf8"));
        for (const script of result.filter(({ url }) => url.startsWith("file:"))) {
          const file = path.relative(outputFolder, fileURLToPath(script.url)).replaceAll("\\", "/");
          files.set(file, [...(files.get(file) ?? []), script.functions.flatMap(({ ranges }) => ranges)]);
        }
      }
    } catch {
      return undefined;
    }
    return files.size === 0 ? undefined : new Coverage(files);
  }

  /**
   * Whether the code from one offset of a file to another ran: the smallest range around both decides.
   * Undefined if no process loaded the file.
   */
  ran(file: string, from: number, to: number): boolean | undefined {
    return this.files.get(file)?.some((ranges) => innermost(ranges, from, to).count > 0);
  }
}

/** V8 nests the ranges: a function is inside its file, a block inside its function. The smallest one decides. */
function innermost(ranges: readonly Range[], from: number, to: number): Range {
  const around = ranges.filter(({ startOffset, endOffset }) => startOffset <= from && to < endOffset);
  // Code outside of every range belongs to no function and no block, it ran when the file was loaded
  const loaded: Range = { startOffset: 0, endOffset: Infinity, count: 1 };
  return around.reduce((smallest, range) => (size(range) < size(smallest) ? range : smallest), loaded);
}

function size({ startOffset, endOffset }: Range): number {
  return endOffset - startOffset;
}

/**
 * The last place before an offset that is not white space, or the offset itself if there is none.
 *
 * A range of V8 can begin with the very token that decides whether it runs: the right side of `a || b` begins at
 * the operator, and it has the count 0 if `a` was always true. A mutant that makes `&&` of it does run the right side.
 * So a change counts as not run only together with the code before it: if both are in a range that never ran,
 * the tests did not get there, whatever the change is.
 */
export function codeBefore(text: string, offset: number): number {
  for (let index = offset - 1; index >= 0; index--) {
    if (text[index]!.trim() !== "") {
      return index;
    }
  }
  return offset;
}

/** The first place where two texts differ, or undefined if they are the same. */
export function firstDifference(text: string, other: string): number | undefined {
  const length = Math.min(text.length, other.length);
  for (let index = 0; index < length; index++) {
    if (text[index] !== other[index]) {
      return index;
    }
  }
  return text.length === other.length ? undefined : length;
}
