# abap-mutation-testing

**Would your ABAP Unit tests notice a bug?** This GitHub Action finds out. It makes one small change to your ABAP code, for
example `>=` to `>`, and runs your unit tests. Then it takes the change back and makes the next one. All of this happens in
memory, your ABAP files are never changed.

- If a test fails, your tests **noticed** the change. That is good.
- If all tests still pass, they **missed** it. A real bug in that place could slip through too.

This is called mutation testing, and each small change is a mutant. The score is the share of changes that your tests noticed.
It is not code coverage: a line can be covered, and still nobody checks its result.

It runs off-stack, without an SAP system, with [abaplint](https://github.com/abaplint/abaplint) and its
[transpiler](https://github.com/abaplint/transpiler).

## Add it to your repository

You need a repository whose ABAP Unit tests already run off-stack with `abap_transpile`.
Add this file as `.github/workflows/mutation.yml`:

```yaml
name: Mutation testing

on:
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  mutation:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: greltel/abap-mutation-testing@v1
```

That is all. It reads the `abap_transpile.json` you already have.

- **A pull request** checks only the lines it changes. If it changes the tests of a class, the whole class is checked.
- **A manual run** (Actions, Mutation testing, Run workflow) checks everything.

## Read the result

The summary page of the run shows the score of each class it checked, and every change that no test noticed:

| Result | Class | Score | Missed |
| --- | --- | --- | --- |
| 🟡 | `zcl_discount` | 83% | 1 of 6 |

🟢 all changes noticed &nbsp; 🟡 some not noticed &nbsp; 🔴 none noticed

```diff
- ELSEIF amount >= 100.
+ ELSEIF amount > 100.
```

Ask yourself: **would that be a bug?** Here it would, an order of exactly 100 loses its discount. So a test for exactly 100 is
missing.

Sometimes the answer is no, because the result stays the same. For example, it makes no difference whether a text is cut to its
own length or not at all. The tool cannot know that, so ignore such a change. For this reason a score of 100% is rarely
possible, and not the goal.

A `+ (statement removed)` line means that the tests still pass without the whole statement, and `+ (code inside removed)`
that they pass without everything inside that `IF`, `ELSE`, `WHEN` or `CATCH`. Often no test reaches that code at all,
for example a `RAISE EXCEPTION` for an input that no test passes.

The report keeps two kinds of missed changes apart, because they need different work:

- **No unit test runs this code.** A test that calls it is missing.
- **Unit tests run this code, but none checks what it does.** An existing test needs one more check.

In a pull request the same is also a note under the line in "Files changed". GitHub shows up to ten of them, the summary page
always has all.

## Settings

All of them are optional.

| Input | Meaning | Default |
|---|---|---|
| `threshold` | Fail below this score, 0 to 100 | The job never fails because of the score |
| `since` | Check only lines changed since this branch, tag or commit. Needs `fetch-depth: 0` for `actions/checkout` | The target branch in a pull request, otherwise everything |
| `exclude` | Classes that are not checked, one name per line. `*` stands for any characters | None |
| `config` | Configuration of `abap_transpile` | `abap_transpile.json` |
| `json` | Also write the report as JSON into this file, see [JSON report](#json-report) | No file |

```yaml
      - uses: greltel/abap-mutation-testing@v1
        with:
          threshold: 80
          exclude: |
            *_demo
            *_benchmark
```

`exclude` leaves the code of a class and of its local classes alone, so it does not count in the score. The unit tests of the
class still run, and the report names every class that was left out this way. A name that matches no class stops the run with a
message, so you notice a typo.

Use it only for demo, sample and benchmark classes, not for classes that just have no tests. The report is there to show you
those.

A name on the same line needs quotes, `exclude: '*_demo'`, because in YAML a `*` at the start means an alias.

If your tests need a step before `abap_transpile`, put the same step before this one.

## JSON report

For a program that works with the result, for example an AI agent that reads the missed changes and proposes tests:
`json: mutation.json` in the Action, or `--json mutation.json` on the command line. The file is written next to the
other reports, also if the score is below the threshold. The Action leaves it in the workspace for a later step of the
job, it uploads nothing.

```json
{
  "version": 1,
  "tool": "1.2.0",
  "score": { "percent": 83.33, "noticed": 5, "missed": 1, "untestable": 0 },
  "threshold": 80,
  "tests": 3,
  "stable": true,
  "onlyChanges": false,
  "mutants": [
    {
      "class": "zcl_discount",
      "file": "src/zcl_discount.clas.abap",
      "line": 22,
      "endLine": 22,
      "mutator": "comparison boundary",
      "before": "ELSEIF amount >= 100.",
      "after": "ELSEIF amount > 100.",
      "status": "survived",
      "runByTests": true
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `version` | Version of this format. It goes up only if a field goes away or changes its meaning, new fields can come at any time |
| `tool` | Version of abap-mutation that wrote the file |
| `score.percent` | 0 to 100, rounded down to two decimals. `null` if no change could be tested |
| `score.noticed`, `score.missed`, `score.untestable` | How many changes the tests noticed, missed, or could not be tested. The last do not count in the score |
| `threshold` | The threshold of the run, or `null` |
| `tests` | How many unit tests ran for each change |
| `stable` | `false` if the unit tests failed at the end without any change. Then the result can be wrong |
| `onlyChanges` | `true` if only changed code was checked, as in a pull request |
| `mutants[].class` | The global class, also for a change in one of its local classes |
| `mutants[].file` | Relative to the folder of the repository, with forward slashes |
| `mutants[].line`, `mutants[].endLine` | First and last line that the change touches, starting at 1 |
| `mutants[].mutator` | The kind of change, in lower case as in [What it changes](#what-it-changes) |
| `mutants[].before`, `mutants[].after` | The code without and with the change, each on one line. `after` is `(statement removed)` or `(code inside removed)` if code was taken out |
| `mutants[].status` | `killed`: a test failed. `timeout`: the tests ran into the time limit. Both count as noticed. `survived`: all tests passed, the change was missed. `untestable`: it could not be tested |
| `mutants[].runByTests` | `false` if no unit test runs the changed code, so a test that calls it is missing. `true` if tests run it. `null` if that is not known, as for an untestable change |
| `mutants[].problem` | Only for `untestable`: the reason |

## What it changes

| Mutator | Example |
|---|---|
| Comparison boundary | `>=` to `>`, `LT` to `LE` |
| Comparison negation | `=` to `<>`, `>` to `<=` |
| Logical | `AND` to `OR` |
| Predicate | `IS INITIAL` to `IS NOT INITIAL`, the same for `BOUND`, `ASSIGNED` and `SUPPLIED`, `line_exists( )` to `NOT line_exists( )` |
| Boolean | `abap_true` to `abap_false` |
| Arithmetic | `+` to `-`, `*` to `/`, `DIV` to `MOD` |
| Statement removal | takes out an assignment, a method call or a change to a table |
| Branch removal | takes out all code inside an `IF`, `ELSEIF`, `ELSE`, `WHEN` or `CATCH` |

It changes the methods of global classes and of their local classes. Comparisons, `AND`, `OR` and calculations are also
changed inside ABAP SQL.
Test classes, programs and function groups are left alone.

## Good to know

A change also counts as noticed if the tests run into the time limit, five times their normal time and at least 10 seconds.
A change that cannot be tested does not count, the report lists it with the reason.

Before the changes are tested, the unit tests run once more to see which code they run. A change in code that no test
runs is not tried, no test can fail because of it. It counts as missed, so this makes a run faster and leaves the score
as it is.

At the end the unit tests run once more without any change. If they fail then, they are not stable, and the report says so.

All unit tests run for every change, with one change on each processor core at the same time.
A pull request is fast, because only its changes are checked. A manual run of a large repository can take long: count on
about one change for every two lines of code in methods.

## On your own machine

Needs Node 22.18 or newer. In the folder of your repository:

```sh
npx abap-mutation
```

`npx abap-mutation --help` shows the options. It writes only into `.abap-mutation` in your repository, a folder that git ignores.

## Development

```sh
npm ci
node src/cli.ts ../my-abap-repo   # run it without a build
npm run check     # type-check, build and test
npm run compare   # every mutant of a fixture once more with the official abap_transpile
npm run real-repos   # the tool on real repositories, compared with what is expected of each
```

`test/fixtures/known-answers` holds the expected result of every mutant next to its line of ABAP. A new mutator needs
its answers there.

`test/real-repos/repos.json` lists real repositories with what a run must give: the number of unit tests, at least so
many changes, no change that cannot be tested apart from the known ones, and stable unit tests. Each repository is
pinned to a commit, and so are the libraries that it fetches, so only a change of this tool can make the check fail.
The workflow "Real repositories" runs it when started by hand, and the release workflow runs it before it publishes
a version or moves the tag `v1`. A new mutator raises the numbers of changes there.

The abaplint versions are pinned exactly, because the engine uses parts of the transpiler that are not public.
Upgrade them only when the tests pass.
