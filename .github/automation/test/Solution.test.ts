import { expect } from "bun:test"

import { Arbitrary, Array as Arr, Effect, Option, Schema } from "effect"

import { Problem } from "../src/Problem.ts"
import { Action, Change, solve, subject } from "../src/Solution.ts"
import { it } from "./lib/effect.ts"

const Entry = Schema.Struct({ change: Change, wrong: Schema.Boolean })
const Case = Schema.Struct({ problem: Problem, entries: Schema.NonEmptyArray(Entry) })

const branch = ({ entries, problem }: typeof Case.Type): Parameters<typeof solve>[1] => ({
  changes: Arr.map(entries, (entry) => entry.change),
  commits: Arr.map(entries, (entry, index) => ({
    sha: `${index}`,
    subject: entry.wrong ? "fix: correct a name" : subject(problem, entry.change),
    changes: [entry.change]
  }))
})

const flagged = (state: Parameters<typeof solve>[1]): ReadonlyArray<string> =>
  Arr.map(
    Arr.filter(state.commits, (commit) => commit.subject === "fix: correct a name"),
    (commit) => commit.sha
  )

const named = Effect.match({
  onFailure: (failure: Effect.Error<ReturnType<typeof solve>>) =>
    failure._tag === "InvalidCommits" ? Arr.map(failure.violations, ({ sha }) => sha) : [],
  onSuccess: () => []
})

const twoSum = Schema.decodeEffect(Problem)({
  questionFrontendId: "1",
  title: "Two Sum",
  titleSlug: "two-sum",
  difficulty: "Easy",
  topicTags: [],
  similarQuestionList: []
})

const add = { action: "add", approach: "iterative" } as const
const update = { action: "update", approach: "recursive" } as const

it.effect("a correct branch gives the first action that it has: add, then update, then remove", () =>
  Effect.gen(function* () {
    const result = yield* Arbitrary.checkEffect(Arbitrary.schema(Case), (input) => {
      const state = branch({ ...input, entries: Arr.map(input.entries, (entry) => ({ ...entry, wrong: false })) })
      const present = Arr.map(state.changes, (change) => change.action)
      const expected = Arr.findFirst(Action.literals, (action) => Arr.contains(present, action))
      return Effect.map(solve(input.problem, state), (solution) => Option.contains(expected, solution.action))
    })
    expect(Arbitrary.formatCheckFailure(result)).toBeUndefined()
  })
)

it.effect("the report names each commit with a wrong subject, and only those", () =>
  Effect.gen(function* () {
    const result = yield* Arbitrary.checkEffect(Arbitrary.schema(Case), (input) => {
      const state = branch(input)
      return solve(input.problem, state).pipe(
        named,
        Effect.map((shas) => Arr.join(shas, ",") === Arr.join(flagged(state), ","))
      )
    })
    expect(Arbitrary.formatCheckFailure(result)).toBeUndefined()
  })
)

it.effect("a branch with no solution file fails, and so does a commit with two kinds of change", () =>
  Effect.gen(function* () {
    const problem = yield* twoSum
    const empty = yield* Effect.flip(solve(problem, { changes: [], commits: [] }))
    const mixed = yield* Effect.flip(
      solve(problem, { changes: [add, update], commits: [{ sha: "abc", subject: "any", changes: [add, update] }] })
    )
    expect(empty.message).toStartWith("The branch solution/two-sum changes no solution file.")
    expect(mixed.message).toBe("Commit abc has more than one action or approach. Use one commit for each.")
  })
)

it.effect("a commit with no solution file can have any subject, and each wrong subject has its line", () =>
  Effect.gen(function* () {
    const problem = yield* twoSum
    const wrong = { subject: "fix: typo", changes: [add] }
    const skipped = yield* solve(problem, {
      changes: [update],
      commits: [{ sha: "def", subject: "ci: any", changes: [] }]
    })
    const failure = yield* Effect.flip(
      solve(problem, {
        changes: [add],
        commits: [
          { sha: "1", ...wrong },
          { sha: "2", ...wrong }
        ]
      })
    )
    expect(skipped.action).toBe("update")
    expect(failure.message).toBe(
      Arr.join(
        [
          `Commit 1 has the subject "fix: typo". Its changes need "solution(leetcode): add iterative 'Two Sum'".`,
          `Commit 2 has the subject "fix: typo". Its changes need "solution(leetcode): add iterative 'Two Sum'".`
        ],
        "\n"
      )
    )
  })
)
