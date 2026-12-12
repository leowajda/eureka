import { Array as Arr, Option, Order, Schema, String as Str } from "effect"

import { url } from "./Problem.ts"
import type { Problem } from "./Problem.ts"
import type { Solution } from "./Solution.ts"

export const Content = Schema.Struct({
  title: Schema.String,
  body: Schema.String,
  labels: Schema.Array(Schema.String),
  assignees: Schema.Array(Schema.String)
})
export interface Content extends Schema.Schema.Type<typeof Content> {}

export const PullRequest = Schema.Struct({ number: Schema.Int, ...Content.fields })
export interface PullRequest extends Schema.Schema.Type<typeof PullRequest> {}

export const Plan = Schema.TaggedUnion({
  Open: { content: Content },
  Update: { number: Schema.Int, content: Content },
  InSync: { number: Schema.Int }
})
export type Plan = typeof Plan.Type

const prefix = { difficulty: "difficulty:", topic: "topic:" } as const

const owned = (label: string): boolean =>
  Str.startsWith(prefix.difficulty)(label) || Str.startsWith(prefix.topic)(label)

const names = (values: ReadonlyArray<string>): ReadonlyArray<string> => Arr.sort(Arr.dedupe(values), Order.String)

const body = (problem: Problem): string =>
  Arr.join(
    [
      `[${problem.title}](${url(problem.slug)})`,
      ...Arr.match(problem.related, {
        onEmpty: () => [],
        onNonEmpty: (related) => [
          "",
          "Related:",
          ...Arr.map(related, (other) => `- [#${other.id} ${other.title}](${url(other.slug)})`)
        ]
      }),
      ""
    ],
    "\n"
  )

export const content = (solution: Solution, owner: string): Content => ({
  title: `${Str.capitalize(solution.action)} ${solution.problem.title}`,
  body: body(solution.problem),
  labels: names([
    `${prefix.difficulty}${Str.toLowerCase(solution.problem.difficulty)}`,
    ...Arr.map(solution.problem.topics, (topic) => `${prefix.topic}${topic.slug}`)
  ]),
  assignees: [owner]
})

export const merge = (current: Content, wanted: Content): Content => ({
  title: wanted.title,
  body: wanted.body,
  labels: names([...Arr.filter(current.labels, (label) => !owned(label)), ...wanted.labels]),
  assignees: names([...current.assignees, ...wanted.assignees])
})

const sameContent = Schema.toEquivalence(Content)

export const plan = (current: Option.Option<PullRequest>, wanted: Content): Plan =>
  Option.match(current, {
    onNone: () => ({ _tag: "Open", content: wanted }),
    onSome: (pullRequest) => {
      const next = merge(pullRequest, wanted)
      return sameContent(merge(pullRequest, pullRequest), next)
        ? { _tag: "InSync", number: pullRequest.number }
        : { _tag: "Update", number: pullRequest.number, content: next }
    }
  })
