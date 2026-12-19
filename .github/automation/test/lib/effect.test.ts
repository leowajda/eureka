import { afterAll, expect } from "bun:test"

import { Clock, Context, Effect, Fiber, Layer, MutableRef, Number, Ref } from "effect"
import { TestClock } from "effect/testing"

import { it, tester } from "./effect.ts"

it.effect("it.effect has a test clock: the time moves only when the test moves it", () =>
  Effect.gen(function* () {
    const fiber = yield* Effect.forkChild(Effect.sleep("1 hour"))
    yield* TestClock.adjust("1 hour")
    yield* Fiber.join(fiber)
    const now = yield* Clock.currentTimeMillis
    expect(now).toBe(3_600_000)
  })
)

it.live("it.live has the real clock", () =>
  Effect.gen(function* () {
    const before = yield* Clock.currentTimeMillis
    yield* Effect.sleep("5 millis")
    const after = yield* Clock.currentTimeMillis
    expect(after).toBeGreaterThan(before)
  })
)

const released = MutableRef.make(false)

it.effect("a test has a scope: the helper releases a resource when the test ends", () =>
  Effect.gen(function* () {
    const resource = yield* Effect.acquireRelease(Effect.succeed("open"), () =>
      Effect.sync(() => MutableRef.set(released, true))
    )
    expect(resource).toBe("open")
    expect(MutableRef.get(released)).toBe(false)
  })
)

afterAll(() => {
  expect(MutableRef.get(released)).toBe(true)
})

class Counter extends Context.Service<
  Counter,
  {
    readonly next: Effect.Effect<number>
  }
>()("Counter") {
  static readonly layer = Layer.effect(
    Counter,
    Effect.gen(function* () {
      const count = yield* Ref.make(0)
      return Counter.of({ next: Ref.updateAndGet(count, Number.increment) })
    })
  )
}

const counted = tester(Counter.layer)

const firstNumber = Effect.gen(function* () {
  const counter = yield* Counter
  const value = yield* counter.next
  expect(value).toBe(1)
})

counted.effect("tester: a test gets a new copy of the services", () => firstNumber)

counted.effect("tester: the next test gets a new copy too", () => firstNumber)
