import { BunRuntime } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { FetchHttpClient } from "effect/http"

import { GitHub } from "./GitHub.ts"
import { LeetCode } from "./LeetCode.ts"
import { report, sync } from "./Sync.ts"

const services = Layer.mergeAll(GitHub.layer, LeetCode.layer).pipe(
  Layer.provide(FetchHttpClient.layer),
  Layer.tapCause(report)
)

BunRuntime.runMain(sync().pipe(Effect.tapCause(report), Effect.provide(services)), { disableErrorReporting: true })
