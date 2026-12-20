import { Boolean as Bool, Cause, Config, Console, Effect, flow, Option, Schema, String as Str } from "effect"

import { GitHub } from "./GitHub.ts"
import type { GitHubError } from "./GitHub.ts"
import { problem } from "./LeetCode.ts"
import type { LeetCode, LeetCodeError, UnknownProblem } from "./LeetCode.ts"
import { content, Plan, plan } from "./PullRequest.ts"
import { slug, solve } from "./Solution.ts"
import type { InvalidCommits, NoSolution, NotSolutionBranch } from "./Solution.ts"

type Failure =
  Config.ConfigError | GitHubError | InvalidCommits | LeetCodeError | NoSolution | NotSolutionBranch | UnknownProblem

const writes = Config.Boolean("DRY_RUN").pipe(Config.withDefault(false), Config.map(Bool.not))

const decide = Effect.fn("Sync.decide")(function* (): Effect.fn.Return<Plan, Failure, GitHub | LeetCode> {
  const github = yield* GitHub
  const owner = yield* Config.String("GITHUB_REPOSITORY_OWNER")
  const name = yield* Config.String("GITHUB_REF_NAME").pipe(Effect.flatMap(slug))
  const [found, state] = yield* Effect.all([problem(name), github.branch], { concurrency: 2 })
  const solution = yield* solve(found, state)
  const current = yield* github.pullRequest
  return plan(current, content(solution, owner))
})

const apply = Plan.match({
  Open: ({ content: wanted }) =>
    GitHub.use((github) => github.open(wanted).pipe(Effect.flatMap(({ number }) => github.update(number, wanted)))),
  Update: ({ content: wanted, number }) => GitHub.use((github) => github.update(number, wanted)),
  InSync: () => Effect.void
})

const line = Schema.encodeEffect(Schema.fromJsonString(Plan))

export const sync = Effect.fn("Sync.sync")(function* (): Effect.fn.Return<Plan, Failure, GitHub | LeetCode> {
  const step = yield* decide()
  yield* line(step).pipe(Effect.orDie, Effect.flatMap(Console.log))
  yield* apply(step).pipe(Effect.when(writes))
  return step
})

const data = flow(Str.replaceAll("%", "%25"), Str.replaceAll("\r", "%0D"), Str.replaceAll("\n", "%0A"))

export const report = <Tagged extends { readonly _tag: string; readonly message: string }>(
  cause: Cause.Cause<Tagged>
): Effect.Effect<void> =>
  cause.pipe(
    Cause.findErrorOption,
    Option.match({
      onNone: () => `::error title=Defect::${cause.pipe(Cause.pretty, data)}`,
      onSome: (failure) => `::error title=${failure._tag}::${data(failure.message)}`
    }),
    Console.error
  )
