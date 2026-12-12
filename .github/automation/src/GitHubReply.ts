import { Array as Arr, Match, Option, Schema, SchemaGetter, String as Str } from "effect"

import { PullRequest } from "./PullRequest.ts"
import { Change, Commit, SolutionFile } from "./Solution.ts"
import type { Action } from "./Solution.ts"

const Status = Schema.Literals(["added", "copied", "modified", "changed", "removed", "unchanged"])

const actions: Record<typeof Status.Type, ReadonlyArray<Action>> = {
  added: ["add"],
  copied: ["add"],
  modified: ["update"],
  changed: ["update"],
  removed: ["remove"],
  unchanged: []
}

const File = Schema.Union([
  Schema.Struct({ status: Schema.Literal("renamed"), filename: Schema.String, previous_filename: Schema.String }),
  Schema.Struct({ status: Status, filename: Schema.String })
])

const change = (action: Action, path: string): Option.Option<Change> =>
  Option.map(Schema.decodeUnknownOption(SolutionFile)(path), (file) => ({ action, approach: file[3] }))

const changes = Match.type<typeof File.Type>().pipe(
  Match.when({ status: "renamed" }, (file) => [change("remove", file.previous_filename), change("add", file.filename)]),
  Match.orElse((file) => Arr.map(actions[file.status], (action) => change(action, file.filename)))
)

export const Changes = Schema.Array(File).pipe(
  Schema.decodeTo(Schema.Array(Change), {
    decode: SchemaGetter.transform(Arr.flatMap((file) => Arr.getSomes(changes(file)))),
    encode: SchemaGetter.forbiddenEncoding
  })
)

export const Comparison = Schema.Struct({
  total_commits: Schema.Int,
  commits: Schema.Array(Schema.Struct({ sha: Schema.String })),
  files: Changes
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
  files: Changes
}).pipe(
  Schema.decodeTo(Commit, {
    decode: SchemaGetter.transform(({ commit, files, sha }) => ({
      sha,
      subject: Arr.headNonEmpty(Str.split(commit.message, "\n")),
      changes: files
    })),
    encode: SchemaGetter.forbiddenEncoding
  })
)

export const PullRequestReply = Schema.Struct({
  number: Schema.Int,
  title: Schema.String,
  body: Schema.OptionFromNullOr(Schema.String),
  labels: Schema.Array(Schema.Struct({ name: Schema.String })),
  assignees: Schema.Array(Schema.Struct({ login: Schema.String }))
}).pipe(
  Schema.decodeTo(PullRequest, {
    decode: SchemaGetter.transform(({ assignees, body, labels, ...reply }) => ({
      ...reply,
      body: Option.getOrElse(body, () => ""),
      labels: Arr.map(labels, (label) => label.name),
      assignees: Arr.map(assignees, (assignee) => assignee.login)
    })),
    encode: SchemaGetter.forbiddenEncoding
  })
)
