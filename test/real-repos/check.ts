/**
 * Runs the tool on real repositories and compares each result with what is expected of it, see repos.json.
 * Every repository is pinned to a commit, and so are the libraries that it fetches without one. Their commits
 * go into a copy of its abap_transpile.json outside of the repository, so nothing that others change can
 * make this check fail.
 *
 * Usage: node test/real-repos/check.ts [name of a repository ...]
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { CONFIG_FILENAME } from "../../src/config.ts";
import { resolveLibrary } from "../../src/libs.ts";
import type { JsonReport } from "../../src/report/json.ts";

interface Expected {
  /** Owner and name on GitHub. */
  repository: string;
  commit: string;
  /** The commit of every library that abap_transpile.json fetches from a URL. */
  libs: Record<string, string>;
  /** Classes that the workflow of the repository excludes. */
  exclude: string[];
  tests: number;
  /** A new mutator adds some, a lower number means that changes got lost. */
  minimumMutants: number;
  /** File and line of every change that is known not to be testable. */
  untestable: string[];
}

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const CACHE = path.join(ROOT, ".cache", "real-repos");
const CLI = path.join(ROOT, "src", "cli.ts");

const all: Expected[] = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "repos.json"), "utf8"));
const names = process.argv.slice(2);
const chosen = all.filter(({ repository }) => names.length === 0 || names.includes(nameOf(repository)));
if (chosen.length === 0 || chosen.length < names.length) {
  console.error(`Unknown repository. Known are: ${all.map(({ repository }) => nameOf(repository)).join(", ")}`);
  process.exit(2);
}

const results = chosen.map((expected) => {
  console.log(`\n=== ${expected.repository} at ${expected.commit.slice(0, 7)}`);
  const problems = check(expected);
  return { expected, ...problems };
});

console.log("\n=== Result");
for (const { expected, line, problems } of results) {
  console.log(`${problems.length === 0 ? "✅" : "❌"} ${nameOf(expected.repository)}: ${line}`);
  problems.forEach((problem) => console.log(`     ${problem}`));
}
process.exitCode = results.every(({ problems }) => problems.length === 0) ? 0 : 1;

function check(expected: Expected): { line: string; problems: string[] } {
  const name = nameOf(expected.repository);
  const folder = resolveLibrary({ url: `https://github.com/${expected.repository}`, ref: expected.commit }, ROOT, CACHE);
  installPackages(folder);
  const config = path.join(CACHE, `${name}.${CONFIG_FILENAME}`);
  fs.writeFileSync(config, JSON.stringify(pinnedConfig(folder, expected), undefined, 2));
  const jsonFile = path.join(CACHE, `${name}.json`);
  fs.rmSync(jsonFile, { force: true });

  const args = [CLI, folder, "--config", config, "--json", jsonFile, ...expected.exclude.flatMap((pattern) => ["--exclude", pattern])];
  const { status } = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (status !== 0 || !fs.existsSync(jsonFile)) {
    return { line: "did not run", problems: [`The tool ended with exit code ${status}`] };
  }
  const report: JsonReport = JSON.parse(fs.readFileSync(jsonFile, "utf8"));
  const { score, tests, mutants, stable } = report;

  const problems: string[] = [];
  if (tests !== expected.tests) {
    problems.push(`${tests} unit tests ran, expected are ${expected.tests}`);
  }
  if (mutants.length < expected.minimumMutants) {
    problems.push(`${mutants.length} changes, expected are at least ${expected.minimumMutants}`);
  }
  const untestable = mutants.filter(({ status }) => status === "untestable");
  for (const { file, line, before, after, problem } of untestable.filter(({ file, line }) => !expected.untestable.includes(`${file}:${line}`))) {
    problems.push(`Could not be tested, and is not known: ${file}:${line} ${before} => ${after}: ${problem}`);
  }
  if (!stable) {
    problems.push("The unit tests failed when they ran again at the end without any change");
  }
  const notRun = mutants.filter(({ runByTests }) => runByTests === false).length;
  const line = `${tests} unit tests, ${mutants.length} changes, score ${score.percent}% (${score.noticed} noticed, ${score.missed} missed, of these ${notRun} in code that no test runs, ${score.untestable} could not be tested)`;
  return { line, problems };
}

/** The abap_transpile.json of the repository, with the commit of every library that it fetches. */
function pinnedConfig(folder: string, { libs }: Expected): object {
  const config = JSON.parse(fs.readFileSync(path.join(folder, CONFIG_FILENAME), "utf8").replace(/^\uFEFF/, ""));
  const pinned = (config.libs ?? []).map((library: { url?: string; ref?: string; folder?: string }) => {
    // A folder that exists wins over the URL, as in abap_transpile. npm ci has pinned it
    if (library.url === undefined || (library.folder !== undefined && fs.existsSync(path.join(folder, library.folder)))) {
      return library;
    }
    const ref = libs[library.url];
    if (ref === undefined) {
      throw new Error(`repos.json has no commit for the library ${library.url}`);
    }
    return { ...library, ref };
  });
  return { ...config, libs: pinned };
}

/** As the Action does it. The lock file pins the packages. */
function installPackages(folder: string): void {
  if (!fs.existsSync(path.join(folder, "package.json")) || fs.existsSync(path.join(folder, "node_modules"))) {
    return;
  }
  const command = fs.existsSync(path.join(folder, "package-lock.json")) ? "ci" : "install";
  const { status } = spawnSync("npm", [command, "--no-audit", "--no-fund"], { cwd: folder, stdio: "inherit", shell: process.platform === "win32" });
  if (status !== 0) {
    throw new Error(`npm ${command} failed in ${folder}`);
  }
}

function nameOf(repository: string): string {
  return repository.split("/")[1]!;
}
