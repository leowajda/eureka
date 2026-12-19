import { Context, Effect, Layer, Option, Schedule, Schema } from "effect"
import { GraphQL, GraphQLClient, GraphQLGroup, GraphQLProtocol } from "effect/graphql"

import { Problem, Slug } from "./Problem.ts"

const Queries = GraphQLGroup.make(
  GraphQL.query("question", {
    document:
      "query question($titleSlug: String!) { question(titleSlug: $titleSlug) { questionFrontendId title titleSlug difficulty topicTags { slug } similarQuestionList { questionFrontendId title titleSlug } } }",
    variables: { titleSlug: Slug },
    result: Schema.Struct({ question: Schema.OptionFromNullOr(Problem) })
  })
)

export class UnknownProblem extends Schema.TaggedError<UnknownProblem, { readonly brand: unique symbol }>()(
  "UnknownProblem",
  { slug: Slug }
) {
  override get message(): string {
    return `LeetCode has no problem with the slug ${this.slug}. Give the branch the slug from the problem address.`
  }
}

export class LeetCodeError extends Schema.TaggedError<LeetCodeError, { readonly brand: unique symbol }>()(
  "LeetCodeError",
  { status: Schema.Option(Schema.Int), detail: Schema.String }
) {
  override get message(): string {
    return Option.match(this.status, {
      onNone: () => `LeetCode gave no usable answer. ${this.detail}`,
      onSome: (status) => `LeetCode answered ${status}. ${this.detail}`
    })
  }
}

export class LeetCode extends Context.Service<LeetCode, GraphQLClient.FromGroup<typeof Queries>>()("LeetCode") {
  static readonly layer = GraphQLClient.make(Queries).pipe(
    Layer.effect(LeetCode),
    Layer.provide(GraphQLProtocol.layerHttp({ url: "https://leetcode.com/graphql" }))
  )
}

export const problem = Effect.fn("LeetCode.problem")(function* (
  slug: Slug
): Effect.fn.Return<Problem, UnknownProblem | LeetCodeError, LeetCode> {
  const leetcode = yield* LeetCode
  const result = yield* leetcode.question({ titleSlug: slug }).pipe(
    Effect.retry({ while: (error) => error.isRetryable, schedule: Schedule.exponential("1 second"), times: 3 }),
    Effect.mapError((error) =>
      LeetCodeError.make({ status: Option.fromUndefinedOr(error.status), detail: error.message })
    )
  )
  return yield* Effect.fromOption(result.question).pipe(Effect.mapError(() => UnknownProblem.make({ slug })))
})
