import { expect } from "bun:test"

import { Arbitrary, Array as Arr, Effect, Schema } from "effect"

import { changes, commit, Comparison, File, pullRequest, PullRequestReply } from "../src/GitHubReply.ts"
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

const agrees = (file: typeof SolutionFile.Type, filename: string): boolean =>
  Arr.every(statuses, ([status, actions]) =>
    sameChanges(
      changes({ status, filename }),
      Arr.map(actions, (action) => ({ action, approach: file[3] }))
    )
  )

it.effect("each file status of GitHub gives its action, and the path gives the approach", () =>
  Effect.gen(function* () {
    const result = yield* Arbitrary.checkEffect(Arbitrary.schema(SolutionFile), (file) =>
      Effect.map(Schema.encodeEffect(SolutionFile)(file), (filename) => agrees(file, filename))
    )
    expect(Arbitrary.formatCheckFailure(result)).toBeUndefined()
  })
)

it.effect("a file that is not a solution file gives no change", () =>
  Effect.gen(function* () {
    const result = yield* Arbitrary.checkEffect(Arbitrary.schema(Schema.String), (filename) =>
      Effect.succeed(Arr.every(statuses, ([status]) => changes({ status, filename }).length === 0))
    )
    expect(Arbitrary.formatCheckFailure(result)).toBeUndefined()
    expect(changes({ status: "added", filename: support })).toEqual([])
  })
)

it.effect("a rename removes the previous solution and adds the new solution", () =>
  Effect.sync(() => {
    const recursive = "java/src/main/java/array/recursive/TwoSum.java"
    expect(changes({ status: "renamed", previous_filename: solution, filename: recursive })).toEqual([
      { action: "remove", approach: "iterative" },
      { action: "add", approach: "recursive" }
    ])
    expect(changes({ status: "renamed", previous_filename: support, filename: solution })).toEqual([
      { action: "add", approach: "iterative" }
    ])
  })
)

it.effect("a comparison that does not list each commit is not valid", () =>
  Effect.gen(function* () {
    const decode = Schema.decodeUnknownEffect(Comparison)
    const complete = yield* decode({ total_commits: 1, commits: [{ sha: "abc" }], files: [] })
    const partial = yield* Effect.flip(decode({ total_commits: 300, commits: [{ sha: "abc" }], files: [] }))
    expect(complete.commits).toEqual([{ sha: "abc" }])
    expect(partial.message).toContain("GitHub lists only a part of the commits")
  })
)

it.effect("a commit reply gives the subject line and the changes", () =>
  Effect.gen(function* () {
    const files = yield* Schema.decodeEffect(Schema.Array(File))([
      { status: "added", filename: solution },
      { status: "modified", filename: support }
    ])
    expect(commit({ sha: "abc", commit: { message: "subject\n\nbody" }, files })).toEqual({
      sha: "abc",
      subject: "subject",
      changes: [{ action: "add", approach: "iterative" }]
    })
  })
)

it.effect("a pull request reply gives the plain pull request, also with no body", () =>
  Effect.gen(function* () {
    const reply = yield* Schema.decodeEffect(Schema.fromJsonString(PullRequestReply))(
      '{"number":7,"title":"Add Two Sum","body":null,"labels":[{"name":"topic:array"}],"assignees":[{"login":"octocat"}]}'
    )
    expect(pullRequest(reply)).toEqual({
      number: 7,
      title: "Add Two Sum",
      body: "",
      labels: ["topic:array"],
      assignees: ["octocat"]
    })
  })
)
