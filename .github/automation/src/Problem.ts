import { Schema } from "effect"

export const Slug = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)),
  Schema.brand("Slug")
)
export type Slug = typeof Slug.Type

const ProblemId = Schema.String.pipe(Schema.brand("ProblemId"))

const Reference = {
  id: ProblemId,
  title: Schema.String,
  slug: Slug
}

const keys = { id: "questionFrontendId", slug: "titleSlug" } as const

export const Problem = Schema.Struct({
  ...Reference,
  difficulty: Schema.Literals(["Easy", "Medium", "Hard"]),
  topics: Schema.Array(Schema.Struct({ slug: Slug })),
  related: Schema.Array(Schema.Struct(Reference).pipe(Schema.encodeKeys(keys)))
}).pipe(Schema.encodeKeys({ ...keys, topics: "topicTags", related: "similarQuestionList" }))
export interface Problem extends Schema.Schema.Type<typeof Problem> {}

export const url = (slug: Slug): string => `https://leetcode.com/problems/${slug}`
