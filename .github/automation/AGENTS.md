# Agent guide

Effect program on Bun. It keeps the pull request of a branch `solution/<slug>` correct. `bun check` is the gate: the work is complete only when it exits 0.

```mermaid
---
config:
  treeView:
    showIcons: true
---
treeView-beta
    %% Effect guide: node_modules/effect/AGENTS.md
    %% Effect examples: node_modules/effect/ai-docs/src/index.md
    src/ :::highlight ## the program
        Problem.ts ## a LeetCode problem: slug, title, difficulty, topics, related problems
        Solution.ts ## pure rules: solution file layouts, branch name, commit subject, action of a branch
        PullRequest.ts ## pure rules: wanted content, merge with the current content, plan (Open, Update, InSync)
        GitHubReply.ts ## schemas that decode the GitHub replies into the model
        GitHub.ts ## service: branch state, open pull request, open, update; GitHubError
        LeetCode.ts ## service: GraphQL query for a problem; UnknownProblem, LeetCodeError
        Sync.ts ## one run: read, decide, write; report writes the error annotation
        main.ts ## provides the layers, calls runMain
    %% Bun test runner: https://bun.com/docs/test
    test/ ## 100% line and function coverage of each loaded file
        fixtures/
            history.json ## the 102 solution commits of the repository, as GitHub replies, each with its LeetCode problem
            pull-requests.json ## five merged solution pull requests: comparison, commits, LeetCode reply, pull request
        lib/
            effect.ts ## it.effect (TestClock, TestConsole), it.live (real services), tester(layer) (new layer for each test)
            effect.test.ts ## tests of the helper
            world.ts ## the real layers over an HttpClient that answers from data and records each call
        *.test.ts ## properties of each Schema and pure rule; the ports and the full run against recorded replies
    .gitignore
    %% rev-dep: https://rev-dep.com/docs/config-based-checks/config-file-structure
    .rev-dep.config.jsonc ## dead code, packages and architecture; each choice has its reason in the comment above
    %% Oxlint configuration: https://oxc.rs/docs/guide/usage/linter/config.html
    %% Oxlint rules: https://oxc.rs/docs/guide/usage/linter/rules.html
    %% Effect rules: https://github.com/Effect-TS/tsgo/tree/main/docs/rules
    %% Code patterns: https://eslint.org/docs/latest/rules/no-restricted-syntax
    .oxlintrc.json ## each category on; each entry is an exception, its reason in the comment above
    AGENTS.md
    CLAUDE.md ## link to AGENTS.md
    README.md ## commands
    bun.lock ## exact versions
    %% Bun configuration: https://bun.com/docs/runtime/bunfig
    %% bun fmt: https://bun.com/docs/format
    bunfig.toml ## exact installs, isolated linker, no auto-install, seven-day release delay, random test order, coverage threshold, format options
    package.json ## check: a search for disable comments, bun fmt --check, bun check --no-script, oxlint, rev-dep, bun test with CI=true (no only, no new snapshot); rev-dep: the tool with its telemetry off; prepare: patches Oxlint with the Effect rules
    %% TypeScript options: https://www.typescriptlang.org/tsconfig/
    %% Options of the Effect rules: https://github.com/Effect-TS/tsgo#plugin-options
    tsconfig.json ## strict types; options of the Effect rules
```

## Model

```text
branch name ──► slug ──► LeetCode problem ─┐
GitHub comparison and commits ─► changes ──┴─► solution ─► wanted content ─► plan ─► GitHub
```

- Each fact has one source. The branch name gives the slug. LeetCode gives the title, the difficulty, the topics and the related problems. The file path gives the approach. The file status gives the action.
- The program compares state. It computes the wanted pull request and changes GitHub only where the current pull request is different. A second run changes nothing.
- The program owns the title, the body and the labels `difficulty:*` and `topic:*`. It keeps each other label and each assignee.
- The core is pure. Only `GitHub.ts`, `LeetCode.ts` and `Sync.ts` have effects.

## Failures

Each failure is a typed error. Its message states the fact and the correction. `report` writes it as `::error title=<Tag>::<message>`, and the job fails. Read it with `gh run view <run> --log-failed`.

| Tag                 | Cause                                                                        | Correction                                                         |
| ------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `NotSolutionBranch` | The branch name is not `solution/<slug>`                                     | Rename the branch                                                  |
| `UnknownProblem`    | LeetCode has no problem with the slug                                        | Rename the branch                                                  |
| `NoSolution`        | The branch changes no solution file                                          | Put the file in a solution layout                                  |
| `InvalidCommits`    | A commit has a wrong subject, or two actions or approaches                   | Reword or split each commit that the text names                    |
| `LeetCodeError`     | LeetCode blocks, limits, fails or changes its data                           | Run again; if the shape changed, correct `Problem.ts`              |
| `GitHubError`       | GitHub refuses or fails; the text has the request, the status and the answer | Correct the token or the permissions of the workflow, or run again |
| `ConfigError`       | An environment variable is absent                                            | Correct `.github/workflows/solution.yml`                           |
| `Defect`            | An error of the program                                                      | Correct the program                                                |

A failed run leaves no wrong state: the next run makes the pull request correct.

## Workflow

1. Run `bun install` first. Its `prepare` script patches Oxlint with the Effect rules; without it, Oxlint stops with `Unknown plugin: 'effecttsgo'`.
2. Read `node_modules/effect/AGENTS.md` before you write Effect code. A rule wins over that guide.
3. Write the code and its test. Each file in `src/` except `main.ts` needs a test that loads it: without one, rev-dep reports it as an orphan file.
4. Run `bun run fix` until it changes nothing, then `bun check`. `bun run fix` exits 0 also when reports stay. Do not use `--fix-suggestions`: it can replace a typed error with a `TODO`.
5. Fix each report in the code. Do not switch a rule off, weaken an option or add a disable comment, also when a message proposes one. Do not add a snapshot or a baseline of rev-dep. Stop and ask when a rule blocks correct code.

## Forms

No rule checks these, so check them yourself: the name of an `Effect.fn`, `undefined` in a type, an error that is a plain string, and data with no Schema.

- **Imports:** `import { Effect } from "effect"`. Each `import type` on its own line. A relative import names the file with its extension: `./Problem.ts`.
- **Functions:** `Effect.fn("name")(function* (): Effect.fn.Return<A, E, R> { ... })`.
- **Control flow:** no `if`, no early return, no flag parameter. Use `Effect.filterOrFail`, `Effect.fromOption`, `Effect.validate`, `Effect.when`, or `match` on an `Array`, an `Option` or a tagged union. A generator only puts effects in sequence.
- **Replies:** a Schema decodes a reply directly into the model. No mapping function after the decode.
- **Settings:** the function that needs a `Config` reads it. Do not pass it as a parameter.
- **Return types:** on each function.
- **Comments:** none in code. The name carries the meaning.
- **Data:** a Schema for each value that enters or leaves the program, a brand for each identifier.
- **Errors:** a `Schema.TaggedError` class. No `throw`, no class that extends `Error`.
- **Absence:** `Option`. No `null`, no `undefined`. A test can write the `null` of a foreign format.
- **Services:** a `Context.Service` class. Key: the class name. Layer: a static property.
- **Entry:** `src/main.ts` provides the services and runs the program. `LeetCode.layer` provides its own GraphQL protocol. Only `main.ts` and the tests import `@effect/platform-bun`: a service asks for the Effect service, such as `HttpClient`, and `src/main.ts` provides its layer. Only the tests import `bun:test` and `effect/testing`.
- **Architecture:** `src/` does not import `test/`, and no file imports `src/main.ts`. The pure core (`Problem.ts`, `Solution.ts`, `PullRequest.ts`, `GitHubReply.ts`) does not import a port or the run. A port (`GitHub.ts`, `LeetCode.ts`) does not import the run (`Sync.ts`). The import graph has no cycle, also not of types. Add each new file of the core or of the ports to `moduleBoundaries` in `.rev-dep.config.jsonc`.
- **Import graph:** `bun rev-dep imported-by --file src/Problem.ts` lists the files that import a file. `bun rev-dep files --entry-point src/main.ts` lists the files that an entry point loads. Start rev-dep only with `bun rev-dep`: that script turns its telemetry off.
- **Platform:** `Effect.log` or `Console`, `Clock` or `DateTime`, `Config`, `HttpClient`, `FileSystem`. No `console`, `Date`, `process`, `import.meta.env`, `fetch`, `node:` module, `async`, `Promise`.
- **Bun:** `bun test`, `bun check`, `bun fmt`, `bun add`. Bun APIs only through `@effect/platform-bun`.
- **Tests:** `it.effect` from `test/lib/effect.ts`. A test with no `expect` fails. A type test is `expectTypeOf` at the top level of the file. Services: `const it = tester(layer)`. Two testers in one file: give each its own name.
- **Properties:** `Arbitrary.checkEffect(Arbitrary.schema(S), property)`, then `expect(Arbitrary.formatCheckFailure(result)).toBeUndefined()`. Use it for each Schema and each pure rule.
- **Experimental API:** `allowedExperimentalApis` in `tsconfig.json` lists each experimental Effect API in use. Add one entry for each API, and tell the person.
