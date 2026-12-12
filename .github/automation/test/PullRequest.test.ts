import { expect } from "bun:test"

import { Arbitrary, Array as Arr, Effect, Option, Schema, String as Str } from "effect"

import { Problem } from "../src/Problem.ts"
import { content, merge, plan, PullRequest } from "../src/PullRequest.ts"
import { Solution } from "../src/Solution.ts"
import { it } from "./lib/effect.ts"

const Case = Schema.Struct({ current: PullRequest, solution: Solution, owner: Schema.String })

const owned = (label: string): boolean => Str.startsWith("difficulty:")(label) || Str.startsWith("topic:")(label)

const twoSum = Schema.decodeEffect(Problem)({
  questionFrontendId: "1",
  title: "Two Sum",
  titleSlug: "two-sum",
  difficulty: "Easy",
  topicTags: [{ slug: "hash-table" }, { slug: "array" }],
  similarQuestionList: [{ questionFrontendId: "15", title: "3Sum", titleSlug: "3sum" }]
})

it.effect("a pull request that has the planned content is in sync", () =>
  Effect.gen(function* () {
    const result = yield* Arbitrary.checkEffect(Arbitrary.schema(Case), ({ current, owner, solution }) => {
      const wanted = content(solution, owner)
      const first = plan(Option.some(current), wanted)
      const after = first._tag === "Update" ? { ...first.content, number: first.number } : current
      return Effect.succeed(plan(Option.some(after), wanted)._tag === "InSync")
    })
    expect(Arbitrary.formatCheckFailure(result)).toBeUndefined()
  })
)

it.effect("a branch with no pull request opens one with the wanted content, and then it is in sync", () =>
  Effect.gen(function* () {
    const result = yield* Arbitrary.checkEffect(Arbitrary.schema(Case), ({ owner, solution }) => {
      const wanted = content(solution, owner)
      const first = plan(Option.none(), wanted)
      const opened = first._tag === "Open" ? Option.some({ ...first.content, number: 1 }) : Option.none()
      return Effect.succeed(Option.isSome(opened) && plan(opened, wanted)._tag === "InSync")
    })
    expect(Arbitrary.formatCheckFailure(result)).toBeUndefined()
  })
)

it.effect("the merge keeps the labels and assignees of a person, and replaces the labels of the program", () =>
  Effect.gen(function* () {
    const result = yield* Arbitrary.checkEffect(Arbitrary.schema(Case), ({ current, owner, solution }) => {
      const wanted = content(solution, owner)
      const merged = merge(current, wanted)
      const kept = Arr.filter(current.labels, (label) => !owned(label))
      return Effect.succeed(
        Arr.every(kept, (label) => Arr.contains(merged.labels, label)) &&
          Arr.join(Arr.filter(merged.labels, owned), ",") === Arr.join(wanted.labels, ",") &&
          Arr.every([...current.assignees, owner], (login) => Arr.contains(merged.assignees, login))
      )
    })
    expect(Arbitrary.formatCheckFailure(result)).toBeUndefined()
  })
)

it.effect("the content of a pull request comes from the problem and the action", () =>
  Effect.gen(function* () {
    const problem = yield* twoSum
    expect(content({ problem, action: "update" }, "octocat")).toEqual({
      title: "Update Two Sum",
      body: "[Two Sum](https://leetcode.com/problems/two-sum)\n\nRelated:\n- [#15 3Sum](https://leetcode.com/problems/3sum)\n",
      labels: ["difficulty:easy", "topic:array", "topic:hash-table"],
      assignees: ["octocat"]
    })
    expect(content({ problem: { ...problem, related: [] }, action: "add" }, "octocat").body).toBe(
      "[Two Sum](https://leetcode.com/problems/two-sum)\n"
    )
  })
)
