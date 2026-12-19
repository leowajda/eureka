import { expect } from "bun:test"

import { Arbitrary, Array as Arr, Effect, Option, Schema } from "effect"

import { Changes, CommitReply, Comparison, PullRequestReply } from "../src/GitHubReply.ts"
import { Change, SolutionFile } from "../src/Solution.ts"
import { it } from "./lib/effect.ts"

const solution = "java/src/main/java/array/iterative/TwoSum.java"
const support = "java/src/main/java/linked_list/ListNode.java"

const statuses = [
  ["added", ["add"]],
  ["copied", ["add"]],
  ["modified", ["update"]],
  ["changed", ["update"]],
  ["removed", ["remove"]],
  ["unchanged", []]
] as const

const sameChanges = Schema.toEquivalence(Schema.Array(Change))

const decode = Schema.decodeUnknownEffect(Changes)

const everyStatus = Effect.fn("everyStatus")(function* (
  filename: string,
  approach: Option.Option<Change["approach"]>
): Effect.fn.Return<boolean, Schema.SchemaError> {
  const found = yield* Effect.forEach(statuses, ([status]) => decode([{ status, filename }]), { concurrency: 1 })
  const expected = Arr.map(statuses, ([, actions]) =>
    Arr.flatMap(actions, (action) =>
      approach.pipe(
        Option.map((known) => ({ action, approach: known })),
        Option.toArray
      )
    )
  )
  return Arr.every(Arr.zip(found, expected), ([actual, wanted]) => sameChanges(actual, wanted))
})

it.effect("each file status of GitHub gives its action, and the path gives the approach", () =>
  Effect.gen(function* () {
    const result = yield* Arbitrary.checkEffect(Arbitrary.schema(SolutionFile), (file) =>
      Effect.flatMap(Schema.encodeEffect(SolutionFile)(file), (filename) => everyStatus(filename, Option.some(file[3])))
    )
    expect(Arbitrary.formatCheckFailure(result)).toBeUndefined()
  })
)

it.effect("a file that is not a solution file gives no change", () =>
  Effect.gen(function* () {
    const result = yield* Arbitrary.checkEffect(Arbitrary.schema(Schema.String), (filename) =>
      everyStatus(filename, Option.none())
    )
    const other = yield* decode([{ status: "added", filename: support }])
    expect(Arbitrary.formatCheckFailure(result)).toBeUndefined()
    expect(other).toEqual([])
  })
)

it.effect("a rename removes the previous solution and adds the new solution", () =>
  Effect.gen(function* () {
    const recursive = "java/src/main/java/array/recursive/TwoSum.java"
    const moved = yield* decode([{ status: "renamed", previous_filename: solution, filename: recursive }])
    const promoted = yield* decode([{ status: "renamed", previous_filename: support, filename: solution }])
    expect(moved).toEqual([
      { action: "remove", approach: "iterative" },
      { action: "add", approach: "recursive" }
    ])
    expect(promoted).toEqual([{ action: "add", approach: "iterative" }])
  })
)

it.effect("a comparison that does not list each commit is not valid", () =>
  Effect.gen(function* () {
    const compare = Schema.decodeUnknownEffect(Comparison)
    const complete = yield* compare({ total_commits: 1, commits: [{ sha: "abc" }], files: [] })
    const partial = yield* Effect.flip(compare({ total_commits: 300, commits: [{ sha: "abc" }], files: [] }))
    expect(complete.commits).toEqual([{ sha: "abc" }])
    expect(partial.message).toContain("GitHub lists only a part of the commits")
  })
)

it.effect("a commit reply gives the subject line and the changes", () =>
  Effect.gen(function* () {
    const commit = yield* Schema.decodeEffect(CommitReply)({
      sha: "abc",
      commit: { message: "subject\n\nbody" },
      files: [
        { status: "added", filename: solution },
        { status: "modified", filename: support }
      ]
    })
    expect(commit).toEqual({ sha: "abc", subject: "subject", changes: [{ action: "add", approach: "iterative" }] })
  })
)

it.effect("a pull request reply gives the plain pull request, also with no body", () =>
  Effect.gen(function* () {
    const reply = yield* Schema.decodeEffect(Schema.fromJsonString(PullRequestReply))(
      '{"number":7,"title":"Add Two Sum","body":null,"labels":[{"name":"topic:array"}],"assignees":[{"login":"octocat"}]}'
    )
    expect(reply).toEqual({
      number: 7,
      title: "Add Two Sum",
      body: "",
      labels: ["topic:array"],
      assignees: ["octocat"]
    })
  })
)
