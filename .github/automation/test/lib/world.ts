import { Array as Arr, ConfigProvider, Context, Effect, Layer, Option, Ref, String as Str } from "effect"
import type { HttpClientRequest } from "effect/http"
import { HttpClient, HttpClientResponse } from "effect/http"

import { GitHub } from "../../src/GitHub.ts"
import { LeetCode } from "../../src/LeetCode.ts"
import type recorded from "../fixtures/pull-requests.json"

type Case = (typeof recorded)[number]

interface Call {
  readonly method: string
  readonly url: string
  readonly authorization: string
  readonly body: string
}

class Calls extends Context.Service<Calls, Ref.Ref<ReadonlyArray<Call>>>()("Calls") {
  static readonly layer = Layer.effect(Calls, Ref.make<ReadonlyArray<Call>>([]))
}

const call = (request: HttpClientRequest.HttpClientRequest, url: URL): Call => ({
  method: request.method,
  url: `${url.pathname}${url.search}`,
  authorization: request.headers["authorization"] ?? "",
  body: request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : ""
})

const web = (answer: (call: Call) => Response): Layer.Layer<HttpClient.HttpClient | Calls> =>
  Layer.effect(
    HttpClient.HttpClient,
    Effect.gen(function* () {
      const calls = yield* Calls
      return HttpClient.make((request, url) =>
        Ref.update(calls, Arr.append(call(request, url))).pipe(
          Effect.as(HttpClientResponse.fromWeb(request, answer(call(request, url))))
        )
      )
    })
  ).pipe(Layer.provideMerge(Calls.layer))

export const made = Effect.gen(function* () {
  const calls = yield* Calls
  return yield* Ref.get(calls)
})

export const written = Effect.map(
  made,
  Arr.filter((entry) => entry.method !== "GET" && !Str.endsWith("/graphql")(entry.url))
)

export const services = (
  answer: (call: Call) => Response,
  settings: Record<string, string>
): Layer.Layer<GitHub | LeetCode | Calls> =>
  Layer.mergeAll(GitHub.layer, LeetCode.layer).pipe(
    Layer.provideMerge(web(answer)),
    Layer.provideMerge(
      ConfigProvider.layer(
        ConfigProvider.fromUnknown({
          GITHUB_REPOSITORY: "leowajda/eureka",
          GITHUB_REPOSITORY_OWNER: "leowajda",
          GITHUB_TOKEN: "secret",
          GITHUB_REF_NAME: "solution/two-sum",
          ...settings
        })
      )
    ),
    Layer.orDie
  )

export const world = (kase: Case, open: boolean, settings: Record<string, string>): ReturnType<typeof services> => {
  const routes = [
    ...Arr.map(kase.commits, (commit) => [`/commits/${commit.sha}`, commit] as const),
    ["/graphql", kase.question] as const,
    ["/compare/", kase.comparison] as const,
    ["/pulls?", open ? [kase.pullRequest] : []] as const
  ]
  return services(
    (request) =>
      Response.json(
        Arr.findFirst(routes, ([part]) => Str.includes(part)(request.url)).pipe(
          Option.match({ onNone: () => kase.pullRequest, onSome: ([, reply]) => reply })
        )
      ),
    { GITHUB_REF_NAME: kase.branch, ...settings }
  )
}
