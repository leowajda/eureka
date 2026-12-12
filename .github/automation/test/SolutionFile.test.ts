import { expect } from "bun:test"

import { Arbitrary, Array as Arr, Effect, Option, Schema } from "effect"

import { slug, SolutionFile } from "../src/Solution.ts"
import { it } from "./lib/effect.ts"

const paths = [
  ["cpp/src/array/iterative/TwoSum.cpp", true],
  ["java/src/main/java/array/iterative/TwoSum.java", true],
  ["python/src/tree/recursive/MaximumDepth.py", true],
  ["scala/src/main/scala/graph/recursive/CloneGraph.scala", true],
  ["java/src/main/java/linked_list/ListNode.java", false],
  ["python/src/array/__init__.py", false],
  ["java/src/main/java/array/iterative/TwoSum.py", false],
  ["java/src/main/java/array/nested/iterative/TwoSum.java", false],
  ["java/src/main/java/array/greedy/TwoSum.java", false],
  [".github/workflows/checks.yml", false]
] as const

it.effect("a solution file has the same path after a decode and an encode", () =>
  Effect.gen(function* () {
    const result = yield* Arbitrary.checkEffect(Arbitrary.schema(SolutionFile), (file) =>
      Schema.encodeEffect(SolutionFile)(file).pipe(
        Effect.flatMap(Schema.decodeEffect(SolutionFile)),
        Effect.map((decoded) => Schema.toEquivalence(SolutionFile)(decoded, file))
      )
    )
    expect(Arbitrary.formatCheckFailure(result)).toBeUndefined()
  })
)

it.effect("only a path of the four layouts is a solution file", () =>
  Effect.sync(() => {
    const found = Arr.map(paths, ([path]) => Option.isSome(Schema.decodeUnknownOption(SolutionFile)(path)))
    expect(found).toEqual(Arr.map(paths, ([, expected]) => expected))
  })
)

it.effect("the name of a solution branch gives the slug", () =>
  Effect.gen(function* () {
    const name = yield* slug("solution/two-sum")
    const failure = yield* Effect.flip(slug("solution/Two_Sum"))
    expect<string>(name).toBe("two-sum")
    expect(failure.message).toBe(
      "The branch solution/Two_Sum is not a solution branch. Use the name solution/<leetcode-slug>."
    )
  })
)
