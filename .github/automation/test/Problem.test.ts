import { expect } from "bun:test"

import { Arbitrary, Effect, Schema } from "effect"

import { Problem, url } from "../src/Problem.ts"
import { it } from "./lib/effect.ts"

it.effect("a problem is the same after an encode to the LeetCode names and a decode", () =>
  Effect.gen(function* () {
    const result = yield* Arbitrary.checkEffect(Arbitrary.schema(Problem), (problem) =>
      Schema.encodeEffect(Problem)(problem).pipe(
        Effect.flatMap(Schema.decodeEffect(Problem)),
        Effect.map((decoded) => Schema.toEquivalence(Problem)(decoded, problem))
      )
    )
    expect(Arbitrary.formatCheckFailure(result)).toBeUndefined()
  })
)

it.effect("a LeetCode reply gives the problem and its address", () =>
  Effect.gen(function* () {
    const problem = yield* Schema.decodeEffect(Problem)({
      questionFrontendId: "1",
      title: "Two Sum",
      titleSlug: "two-sum",
      difficulty: "Easy",
      topicTags: [{ slug: "array" }],
      similarQuestionList: [{ questionFrontendId: "15", title: "3Sum", titleSlug: "3sum" }]
    })
    expect(problem).toMatchObject({ id: "1", topics: [{ slug: "array" }], related: [{ id: "15", slug: "3sum" }] })
    expect(url(problem.slug)).toBe("https://leetcode.com/problems/two-sum")
  })
)
