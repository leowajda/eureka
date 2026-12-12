import { expect } from "bun:test"

import { Array as Arr, Cause, Effect, Schema, String as Str } from "effect"
import { TestConsole } from "effect/testing"

import { report, sync } from "../src/Sync.ts"
import cases from "./fixtures/pull-requests.json"
import { tester } from "./lib/effect.ts"
import { world, written } from "./lib/world.ts"

const Written = Schema.fromJsonString(Schema.Struct({ title: Schema.String, body: Schema.String }))

const incomplete = [41, 46]

for (const kase of cases) {
  const first = tester(world(kase, false, {}))
  const second = tester(world(kase, true, {}))
  const dry = tester(world(kase, false, { DRY_RUN: "true" }))

  first.effect(`a new branch opens pull request ${kase.pullRequest.number} with the real title and body`, () =>
    Effect.gen(function* () {
      const step = yield* sync()
      const calls = yield* written
      const bodies = yield* Effect.forEach(calls, (call) => Schema.decodeEffect(Written)(call.body), { concurrency: 1 })
      const real = { title: kase.pullRequest.title, body: kase.pullRequest.body }
      expect(step._tag).toBe("Open")
      expect(Arr.map(calls, (call) => call.method)).toEqual(["POST", "PATCH"])
      expect(bodies).toEqual([real, real])
    })
  )

  second.effect(
    `a second run changes the real pull request ${kase.pullRequest.number} only if a label or an assignee is absent`,
    () =>
      Effect.gen(function* () {
        const step = yield* sync()
        const calls = yield* written
        const partial = Arr.contains(incomplete, kase.pullRequest.number)
        expect(step._tag).toBe(partial ? "Update" : "InSync")
        expect(Arr.map(calls, (call) => call.method)).toEqual(partial ? ["PATCH"] : [])
      })
  )

  dry.effect(`a dry run of pull request ${kase.pullRequest.number} writes the plan and no data`, () =>
    Effect.gen(function* () {
      yield* sync()
      const calls = yield* written
      const lines = yield* TestConsole.logLines
      expect(calls).toEqual([])
      expect(Arr.join(Arr.map(lines, String), "\n")).toStartWith('{"_tag":"Open","content":{"title":"Add ')
    })
  )
}

for (const kase of Arr.take(cases, 1)) {
  const elsewhere = tester(world(kase, false, { GITHUB_REF_NAME: "feature/x" }))
  const careless = tester(
    world(
      { ...kase, commits: Arr.map(kase.commits, (commit) => ({ ...commit, commit: { message: "fix: typo" } })) },
      false,
      {}
    )
  )

  elsewhere.effect("a branch that is not a solution branch fails, and the report is one annotation", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(sync())
      yield* report(Cause.fail(failure))
      const lines = yield* TestConsole.errorLines
      expect(lines).toEqual([
        "::error title=NotSolutionBranch::The branch feature/x is not a solution branch. Use the name solution/<leetcode-slug>."
      ])
    })
  )

  careless.effect("wrong subjects stop the run before a write, and the report has a line for each commit", () =>
    Effect.gen(function* () {
      const cause = yield* sync().pipe(Effect.sandbox, Effect.flip)
      yield* report(cause)
      const calls = yield* written
      const lines = yield* TestConsole.errorLines
      expect(calls).toEqual([])
      expect(Arr.join(Arr.map(lines, String), "")).toStartWith("::error title=InvalidCommits::Commit ")
      expect(Str.split("%0A")(Arr.join(Arr.map(lines, String), ""))).toHaveLength(kase.commits.length)
    })
  )

  elsewhere.effect("a defect is one annotation with the trace, and its line ends are escaped", () =>
    Effect.gen(function* () {
      yield* report(Cause.die("a\nb%"))
      const lines = yield* TestConsole.errorLines
      expect(Arr.join(Arr.map(lines, String), "")).toStartWith("::error title=Defect::")
      expect(Arr.join(Arr.map(lines, String), "")).toContain("a%0Ab%25")
    })
  )
}
