import { expect } from "bun:test"

import { Array as Arr, Effect, Option, String as Str } from "effect"

import { GitHub } from "../src/GitHub.ts"
import { tester } from "./lib/effect.ts"
import { made, services } from "./lib/world.ts"

const pull = {
  number: 7,
  title: "Add Two Sum",
  body: "text",
  labels: [{ name: "bug" }],
  assignees: [{ login: "octocat" }]
}
const added = { status: "added", filename: "python/src/array/iterative/TwoSum.py" }

const healthy = tester(
  services(
    (call) =>
      Response.json(
        Arr.findFirst(
          [
            ["/compare/", { total_commits: 1, commits: [{ sha: "abc" }], files: [added] }],
            ["/commits/", { sha: "abc", commit: { message: "subject" }, files: [added] }],
            ["/pulls?", [pull]]
          ] as const,
          ([part]) => Str.includes(part)(call.url)
        ).pipe(Option.match({ onNone: () => pull, onSome: ([, reply]) => reply }))
      ),
    {}
  )
)

healthy.effect("the branch state comes from the comparison and from each commit", () =>
  Effect.gen(function* () {
    const service = yield* GitHub
    const state = yield* service.branch("master", "solution/two-sum")
    const calls = yield* made
    const change = { action: "add", approach: "iterative" } as const
    expect(state).toEqual({ changes: [change], commits: [{ sha: "abc", subject: "subject", changes: [change] }] })
    expect(Arr.map(calls, (call) => `${call.method} ${call.url} ${call.authorization}`)).toEqual([
      "GET /repos/leowajda/eureka/compare/master...solution/two-sum Bearer secret",
      "GET /repos/leowajda/eureka/commits/abc Bearer secret"
    ])
  })
)

healthy.effect("the open pull request of a branch comes from the list of the owner", () =>
  Effect.gen(function* () {
    const service = yield* GitHub
    const found = yield* service.pullRequest("master", "solution/two-sum")
    const calls = yield* made
    expect(Option.getOrThrow(found)).toEqual({
      number: 7,
      title: "Add Two Sum",
      body: "text",
      labels: ["bug"],
      assignees: ["octocat"]
    })
    expect(Arr.map(calls, (call) => call.url)).toEqual([
      "/repos/leowajda/eureka/pulls?state=open&base=master&head=leowajda%3Asolution%2Ftwo-sum"
    ])
  })
)

healthy.effect("a new pull request and a changed pull request send their data as JSON", () =>
  Effect.gen(function* () {
    const service = yield* GitHub
    const opened = yield* service.open({ title: "Add Two Sum", body: "text", head: "solution/two-sum", base: "master" })
    yield* service.update(opened.number, { title: "Add Two Sum", body: "text", labels: ["topic:array"], assignees: [] })
    const calls = yield* made
    expect(Arr.map(calls, (call) => [call.method, call.url, call.body])).toEqual([
      [
        "POST",
        "/repos/leowajda/eureka/pulls",
        '{"title":"Add Two Sum","body":"text","head":"solution/two-sum","base":"master"}'
      ],
      [
        "PATCH",
        "/repos/leowajda/eureka/issues/7",
        '{"title":"Add Two Sum","body":"text","labels":["topic:array"],"assignees":[]}'
      ]
    ])
  })
)
