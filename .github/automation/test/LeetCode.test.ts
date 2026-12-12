import { expect } from "bun:test"

import { Array as Arr, Effect, Fiber } from "effect"
import { TestClock } from "effect/testing"

import { problem } from "../src/LeetCode.ts"
import { slug } from "../src/Solution.ts"
import cases from "./fixtures/pull-requests.json"
import { tester } from "./lib/effect.ts"
import { made, services } from "./lib/world.ts"

const leetcode = (answer: () => Response): ReturnType<typeof services> => services(answer, {})

const twoSum = Effect.flatMap(slug("solution/two-sum"), problem)

const known = tester(leetcode(() => Response.json(cases[0]?.question ?? {})))

known.effect("a recorded LeetCode reply gives the problem", () =>
  Effect.gen(function* () {
    const found = yield* twoSum
    const calls = yield* made
    expect(found).toMatchObject({ id: "1", title: "Two Sum", difficulty: "Easy" })
    expect<ReadonlyArray<string>>(Arr.map(found.topics, (topic) => topic.slug)).toEqual(["array", "hash-table"])
    expect(Arr.map(calls, (call) => [call.method, call.url])).toEqual([["POST", "/graphql"]])
    expect(calls[0]?.body).toContain('"variables":{"titleSlug":"two-sum"}')
  })
)

const unknown = tester(
  leetcode(() => new Response('{"data":{"question":null}}', { headers: { "content-type": "application/json" } }))
)

unknown.effect("a slug that LeetCode does not know is an error that names the slug", () =>
  Effect.gen(function* () {
    const failure = yield* Effect.flip(twoSum)
    expect(failure.message).toBe(
      "LeetCode has no problem with the slug two-sum. Give the branch the slug from the problem address."
    )
  })
)

const blocked = tester(leetcode(() => new Response("<html>Just a moment...</html>", { status: 403 })))

blocked.effect("a block by LeetCode gives the status, and the program does not try again", () =>
  Effect.gen(function* () {
    const failure = yield* Effect.flip(twoSum)
    const calls = yield* made
    expect(failure.message).toStartWith("LeetCode answered 403. ")
    expect(calls).toHaveLength(1)
  })
)

const changed = tester(leetcode(() => Response.json({ data: { question: { title: "Two Sum" } } })))

changed.effect("a reply in an unknown shape is an error", () =>
  Effect.gen(function* () {
    const failure = yield* Effect.flip(twoSum)
    expect(failure._tag).toBe("LeetCodeError")
    expect(failure.message).toStartWith("LeetCode gave no usable answer. ")
  })
)

const down = tester(leetcode(() => new Response("down", { status: 503 })))

down.effect("the program tries four times when LeetCode is not available", () =>
  Effect.gen(function* () {
    const read = yield* twoSum.pipe(Effect.flip, Effect.forkChild)
    yield* TestClock.adjust("1 minute")
    const failure = yield* Fiber.join(read)
    const calls = yield* made
    expect(failure.message).toStartWith("LeetCode answered 503. ")
    expect(calls).toHaveLength(4)
  })
)
