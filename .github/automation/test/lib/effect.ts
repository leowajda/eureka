import { expect, onTestFinished, test } from "bun:test"

import type { Scope } from "effect"
import { Effect, Fiber, Layer } from "effect"
import { TestClock, TestConsole } from "effect/testing"

interface Tester<R> {
  readonly effect: <A, E>(name: string, body: () => Effect.Effect<A, E, R | Scope.Scope>) => void
  readonly live: <A, E>(name: string, body: () => Effect.Effect<A, E, R | Scope.Scope>) => void
}

const TestClockAndConsole = Layer.mergeAll(TestClock.layer(), TestConsole.layer)

const run = <A, E, R>(
  name: string,
  body: () => Effect.Effect<A, E, R | Scope.Scope>,
  services: Layer.Layer<R>
): void => {
  test(name, () => {
    expect.hasAssertions()
    const testEnded = new AbortController()
    const fiber = Effect.runFork(Effect.suspend(body).pipe(Effect.scoped, Effect.provide(services)), {
      signal: testEnded.signal
    })
    const finalizersDone = fiber.pipe(Fiber.await, Effect.asVoid)
    const resultUnlessBunStoppedTheTest = fiber.pipe(
      Fiber.await,
      Effect.flatMap((exit) => (testEnded.signal.aborted ? Effect.void : Effect.asVoid(exit)))
    )
    onTestFinished(() => {
      testEnded.abort()
      return Effect.runPromise(finalizersDone)
    })
    return Effect.runPromise(resultUnlessBunStoppedTheTest)
  })
}

export const tester = <R, E>(services: Layer.Layer<R, E>): Tester<R> => {
  const servicesOrDefect = services.pipe(Layer.orDie)
  return {
    effect: (name, body): void => {
      run(name, body, Layer.provideMerge(servicesOrDefect, TestClockAndConsole))
    },
    live: (name, body): void => {
      run(name, body, servicesOrDefect)
    }
  }
}

export const it = tester(Layer.empty)
