import { expect } from "bun:test"

import { Array as Arr, Effect, Fiber, Option } from "effect"
import { TestClock } from "effect/testing"

import { GitHub } from "../src/GitHub.ts"
import { tester } from "./lib/effect.ts"
import { made, services } from "./lib/world.ts"

const refused = tester(
  services(() => Response.json({ message: "Resource not accessible by integration" }, { status: 403 }), {})
)

refused.effect("a refusal of GitHub gives the status and the answer of GitHub", () =>
  Effect.gen(function* () {
    const service = yield* GitHub
    const failure = yield* Effect.flip(service.open({ title: "", body: "", head: "solution/two-sum", base: "master" }))
    const calls = yield* made
    expect(failure.message).toBe(
      'GitHub answered 403 to POST /pulls. {"message":"Resource not accessible by integration"}'
    )
    expect(calls).toHaveLength(1)
  })
)

const changed = tester(services(() => Response.json({ unknown: "shape" }), {}))

changed.effect("an answer in an unknown shape gives an error with no status", () =>
  Effect.gen(function* () {
    const service = yield* GitHub
    const failure = yield* Effect.flip(service.pullRequest("master", "solution/two-sum"))
    expect(Option.isNone(failure.status)).toBe(true)
    expect(failure.message).toStartWith("GitHub gave no usable answer to GET /pulls. ")
  })
)

const down = tester(services(() => new Response("upstream down", { status: 503 }), {}))

down.effect("a read tries four times when GitHub is not available, and a write tries one time", () =>
  Effect.gen(function* () {
    const service = yield* GitHub
    const read = yield* service.pullRequest("master", "solution/two-sum").pipe(Effect.flip, Effect.forkChild)
    yield* TestClock.adjust("1 minute")
    const failure = yield* Fiber.join(read)
    yield* Effect.flip(service.update(7, { title: "", body: "", labels: [], assignees: [] }))
    const calls = yield* made
    expect(failure.message).toBe("GitHub answered 503 to GET /pulls. upstream down")
    expect(Arr.map(calls, (call) => call.method)).toEqual(["GET", "GET", "GET", "GET", "PATCH"])
  })
)

const cut = tester(
  services(
    () =>
      new Response(
        new ReadableStream({
          start: (controller): void => {
            controller.error("cut")
          }
        }),
        { status: 500 }
      ),
    {}
  )
)

cut.effect("an answer that breaks during the read keeps its status", () =>
  Effect.gen(function* () {
    const service = yield* GitHub
    const failure = yield* Effect.flip(service.update(7, { title: "", body: "", labels: [], assignees: [] }))
    expect(Option.getOrThrow(failure.status)).toBe(500)
    expect(failure.message).toStartWith("GitHub answered 500 to PATCH /issues/7. ")
  })
)
