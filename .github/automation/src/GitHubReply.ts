import { Array as Arr, Option, Schema, String as Str } from "effect"

import type { PullRequest } from "./PullRequest.ts"
import { SolutionFile } from "./Solution.ts"
import type { Action, Change, Commit } from "./Solution.ts"

const Status = Schema.Literals(["added", "copied", "modified", "changed", "removed", "unchanged"])

const actions: Record<typeof Status.Type, ReadonlyArray<Action>> = {
  added: ["add"],
  copied: ["add"],
  modified: ["update"],
  changed: ["update"],
  removed: ["remove"],
  unchanged: []
}

export const File = Schema.Union([
  Schema.Struct({ status: Schema.Literal("renamed"), filename: Schema.String, previous_filename: Schema.String }),
  Schema.Struct({ status: Status, filename: Schema.String })
])
export type File = typeof File.Type

const change = (action: Action, path: string): Option.Option<Change> =>
  Option.map(Schema.decodeUnknownOption(SolutionFile)(path), (file) => ({ action, approach: file[3] }))

export const changes = (file: File): ReadonlyArray<Change> =>
  file.status === "renamed"
    ? Arr.getSomes([change("remove", file.previous_filename), change("add", file.filename)])
    : Arr.getSomes(Arr.map(actions[file.status], (action) => change(action, file.filename)))

export const Comparison = Schema.Struct({
  total_commits: Schema.Int,
  commits: Schema.Array(Schema.Struct({ sha: Schema.String })),
  files: Schema.Array(File)
}).pipe(
  Schema.check(
    Schema.makeFilter(
      (comparison) =>
        comparison.total_commits === comparison.commits.length || "GitHub lists only a part of the commits"
    )
  )
)

export const CommitReply = Schema.Struct({
  sha: Schema.String,
  commit: Schema.Struct({ message: Schema.String }),
  files: Schema.Array(File)
})

export const commit = (reply: typeof CommitReply.Type): Commit => ({
  sha: reply.sha,
  subject: Arr.headNonEmpty(Str.split(reply.commit.message, "\n")),
  changes: Arr.flatMap(reply.files, changes)
})

export const PullRequestReply = Schema.Struct({
  number: Schema.Int,
  title: Schema.String,
  body: Schema.OptionFromNullOr(Schema.String),
  labels: Schema.Array(Schema.Struct({ name: Schema.String })),
  assignees: Schema.Array(Schema.Struct({ login: Schema.String }))
})

export const pullRequest = (reply: typeof PullRequestReply.Type): PullRequest => ({
  number: reply.number,
  title: reply.title,
  body: Option.getOrElse(reply.body, () => ""),
  labels: Arr.map(reply.labels, (label) => label.name),
  assignees: Arr.map(reply.assignees, (assignee) => assignee.login)
})
