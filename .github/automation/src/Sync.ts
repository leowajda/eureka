import { Cause, Config, Console, Effect, flow, Option, Schema, String as Str } from "effect"

import { GitHub } from "./GitHub.ts"
import type { GitHubError } from "./GitHub.ts"
import { problem } from "./LeetCode.ts"
import type { LeetCode, LeetCodeError, UnknownProblem } from "./LeetCode.ts"
import { content, Plan, plan } from "./PullRequest.ts"
import { slug, solve } from "./Solution.ts"
import type { InvalidCommits, NoSolution, NotSolutionBranch } from "./Solution.ts"

type Failure =
  Config.ConfigError | GitHubError | InvalidCommits | LeetCodeError | NoSolution | NotSolutionBranch | UnknownProblem

const settings = Config.all({
  base: Config.String("BASE_BRANCH").pipe(Config.withDefault("master")),
  branch: Config.String("GITHUB_REF_NAME"),
  dryRun: Config.Boolean("DRY_RUN").pipe(Config.withDefault(false)),
  owner: Config.String("GITHUB_REPOSITORY_OWNER")
})

const decide = Effect.fn("Sync.decide")(function* (
  base: string,
  head: string,
  owner: string
): Effect.fn.Return<Plan, Failure, GitHub | LeetCode> {
  const github = yield* GitHub
  const name = yield* slug(head)
  const [found, state] = yield* Effect.all([problem(name), github.branch(base, head)], { concurrency: 2 })
  const solution = yield* solve(found, state)
  const current = yield* github.pullRequest(base, head)
  return plan(current, content(solution, owner))
})

const apply = Effect.fn("Sync.apply")(function* (
  step: Plan,
  base: string,
  head: string
): Effect.fn.Return<void, GitHubError, GitHub> {
  const github = yield* GitHub
  yield* Plan.match(step, {
    Open: ({ content: wanted }) =>
      github
        .open({ title: wanted.title, body: wanted.body, head, base })
        .pipe(Effect.flatMap((opened) => github.update(opened.number, wanted))),
    Update: ({ content: wanted, number }) => github.update(number, wanted),
    InSync: () => Effect.void
  })
})

const line = Schema.encodeEffect(Schema.fromJsonString(Plan))

export const sync = Effect.fn("Sync.sync")(function* (): Effect.fn.Return<Plan, Failure, GitHub | LeetCode> {
  const { base, branch, dryRun, owner } = yield* settings
  const step = yield* decide(base, branch, owner)
  yield* line(step).pipe(Effect.orDie, Effect.flatMap(Console.log))
  if (!dryRun) {
    yield* apply(step, base, branch)
  }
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
