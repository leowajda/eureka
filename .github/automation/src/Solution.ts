import type { Option } from "effect"
import { Array as Arr, Effect, Schema } from "effect"

import { Problem, Slug } from "./Problem.ts"

const Segment = Schema.String.pipe(Schema.check(Schema.isPattern(/^[^/]+$/u)))

const SolutionBranch = Schema.TemplateLiteralParser(["solution/", Slug])

const Approach = Schema.Literals(["iterative", "recursive"])

export const Action = Schema.Literals(["add", "update", "remove"])
export type Action = typeof Action.Type

export const SolutionFile = Schema.Union([
  Schema.TemplateLiteralParser(["cpp/src/", Segment, "/", Approach, "/", Segment, ".cpp"]),
  Schema.TemplateLiteralParser(["java/src/main/java/", Segment, "/", Approach, "/", Segment, ".java"]),
  Schema.TemplateLiteralParser(["python/src/", Segment, "/", Approach, "/", Segment, ".py"]),
  Schema.TemplateLiteralParser(["scala/src/main/scala/", Segment, "/", Approach, "/", Segment, ".scala"])
])

export const Change = Schema.Struct({ action: Action, approach: Approach })
export interface Change extends Schema.Schema.Type<typeof Change> {}

export const Commit = Schema.Struct({ sha: Schema.String, subject: Schema.String, changes: Schema.Array(Change) })
export interface Commit extends Schema.Schema.Type<typeof Commit> {}

export const Branch = Schema.Struct({ changes: Schema.Array(Change), commits: Schema.Array(Commit) })
export interface Branch extends Schema.Schema.Type<typeof Branch> {}

export const Solution = Schema.Struct({ problem: Problem, action: Action })
export interface Solution extends Schema.Schema.Type<typeof Solution> {}

export const Violation = Schema.TaggedUnion({
  MixedCommit: { sha: Schema.String },
  WrongSubject: { sha: Schema.String, actual: Schema.String, expected: Schema.String }
})
export type Violation = typeof Violation.Type

const describe = Violation.match({
  MixedCommit: ({ sha }) => `Commit ${sha} has more than one action or approach. Use one commit for each.`,
  WrongSubject: ({ actual, expected, sha }) =>
    `Commit ${sha} has the subject "${actual}". Its changes need "${expected}".`
})

export class NotSolutionBranch extends Schema.TaggedError<NotSolutionBranch, { readonly brand: unique symbol }>()(
  "NotSolutionBranch",
  { branch: Schema.String }
) {
  override get message(): string {
    return `The branch ${this.branch} is not a solution branch. Use the name solution/<leetcode-slug>.`
  }
}

export class NoSolution extends Schema.TaggedError<NoSolution, { readonly brand: unique symbol }>()("NoSolution", {
  slug: Slug
}) {
  override get message(): string {
    return `The branch solution/${this.slug} changes no solution file. A solution file has the path <language root>/<topic>/<iterative|recursive>/<Name>.<extension>.`
  }
}

export class InvalidCommits extends Schema.TaggedError<InvalidCommits, { readonly brand: unique symbol }>()(
  "InvalidCommits",
  { violations: Schema.NonEmptyArray(Violation) }
) {
  override get message(): string {
    return Arr.join(Arr.map(this.violations, describe), "\n")
  }
}

export const slug = (branch: string): Effect.Effect<Slug, NotSolutionBranch> =>
  Schema.decodeUnknownEffect(SolutionBranch)(branch).pipe(
    Effect.mapBoth({ onSuccess: (name) => name[1], onFailure: () => NotSolutionBranch.make({ branch }) })
  )

export const subject = (problem: Problem, change: Change): string =>
  `solution(leetcode): ${change.action} ${change.approach} '${problem.title}'`

const check = (problem: Problem, commit: Commit): Effect.Effect<ReadonlyArray<string>, Violation> =>
  Effect.succeed(Arr.dedupe(Arr.map(commit.changes, (change) => subject(problem, change)))).pipe(
    Effect.filterOrFail(
      (subjects) => subjects.length < 2,
      () => Violation.cases.MixedCommit.make({ sha: commit.sha })
    ),
    Effect.filterOrFail(
      Arr.every((expected) => expected === commit.subject),
      ([expected = ""]) => Violation.cases.WrongSubject.make({ sha: commit.sha, actual: commit.subject, expected })
    )
  )

const action = (changes: ReadonlyArray<Change>): Option.Option<Action> =>
  Arr.findFirst(Action.literals, (candidate) => Arr.some(changes, (change) => change.action === candidate))

export const solve = Effect.fn("Solution.solve")(function* (
  problem: Problem,
  branch: Branch
): Effect.fn.Return<Solution, NoSolution | InvalidCommits> {
  const first = yield* Effect.fromOption(action(branch.changes), () => NoSolution.make({ slug: problem.slug }))
  yield* Effect.validate(branch.commits, (commit) => check(problem, commit), { discard: true }).pipe(
    Effect.mapError((violations) => InvalidCommits.make({ violations }))
  )
  return { problem, action: first }
})
