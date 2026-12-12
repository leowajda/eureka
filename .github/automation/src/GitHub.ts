import { Array as Arr, Config, Context, Effect, flow, Layer, Option, Schedule, Schema } from "effect"
import type { HttpClientError } from "effect/http"
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"

import { changes, commit, CommitReply, Comparison, pullRequest, PullRequestReply } from "./GitHubReply.ts"
import type { Content, PullRequest } from "./PullRequest.ts"
import type { Branch } from "./Solution.ts"

export class GitHubError extends Schema.TaggedError<GitHubError, { readonly brand: unique symbol }>()("GitHubError", {
  request: Schema.String,
  status: Schema.Option(Schema.Int),
  detail: Schema.String
}) {
  override get message(): string {
    return Option.match(this.status, {
      onNone: () => `GitHub gave no usable answer to ${this.request}. ${this.detail}`,
      onSome: (status) => `GitHub answered ${status} to ${this.request}. ${this.detail}`
    })
  }
}

type Failure = HttpClientError.HttpClientError | Schema.SchemaError

const answer = (error: Failure): Option.Option<HttpClientResponse.HttpClientResponse> =>
  error._tag === "HttpClientError" ? Option.fromUndefinedOr(error.response) : Option.none()

const refuse =
  (request: HttpClientRequest.HttpClientRequest) =>
  (error: Failure): Effect.Effect<never, GitHubError> =>
    Option.match(answer(error), {
      onNone: () => Effect.succeed({ status: Option.none<number>(), detail: error.message }),
      onSome: (response) =>
        response.text.pipe(
          Effect.orElseSucceed(() => error.message),
          Effect.map((detail) => ({ status: Option.some(response.status), detail }))
        )
    }).pipe(Effect.flatMap((fields) => GitHubError.make({ request: `${request.method} ${request.url}`, ...fields })))

const settings = Config.all({
  api: Config.String("GITHUB_API_URL").pipe(Config.withDefault("https://api.github.com")),
  repository: Config.String("GITHUB_REPOSITORY"),
  owner: Config.String("GITHUB_REPOSITORY_OWNER"),
  token: Config.Redacted("GITHUB_TOKEN")
})

const repository = Effect.gen(function* () {
  const { api, owner, repository: name, token } = yield* settings
  const write = (yield* HttpClient.HttpClient).pipe(
    HttpClient.mapRequest(
      flow(
        HttpClientRequest.prependUrl(`${api}/repos/${name}`),
        HttpClientRequest.bearerToken(token),
        HttpClientRequest.setHeaders({ accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" })
      )
    ),
    HttpClient.filterStatusOk
  )
  const read = HttpClient.retryTransient(write, { schedule: Schedule.exponential("1 second"), times: 3 })
  const ask = <Reply extends Schema.Top>(
    client: typeof write,
    request: HttpClientRequest.HttpClientRequest,
    reply: Reply
  ): Effect.Effect<Reply["Type"], GitHubError, Reply["DecodingServices"]> =>
    client
      .execute(request)
      .pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(reply)), Effect.catch(refuse(request)))
  return { ask, owner, read, write }
})

export class GitHub extends Context.Service<
  GitHub,
  {
    readonly branch: (base: string, head: string) => Effect.Effect<Branch, GitHubError>
    readonly pullRequest: (base: string, head: string) => Effect.Effect<Option.Option<PullRequest>, GitHubError>
    readonly open: (draft: {
      readonly title: string
      readonly body: string
      readonly head: string
      readonly base: string
    }) => Effect.Effect<PullRequest, GitHubError>
    readonly update: (number: number, content: Content) => Effect.Effect<void, GitHubError>
  }
>()("GitHub") {
  static readonly layer = Layer.effect(
    GitHub,
    Effect.map(repository, ({ ask, owner, read, write }) =>
      GitHub.of({
        branch: Effect.fn("GitHub.branch")(function* (
          base: string,
          head: string
        ): Effect.fn.Return<Branch, GitHubError> {
          const comparison = yield* ask(read, HttpClientRequest.get(`/compare/${base}...${head}`), Comparison)
          const commits = yield* Effect.forEach(
            comparison.commits,
            ({ sha }) => ask(read, HttpClientRequest.get(`/commits/${sha}`), CommitReply),
            { concurrency: 4 }
          )
          return { changes: Arr.flatMap(comparison.files, changes), commits: Arr.map(commits, commit) }
        }),
        pullRequest: Effect.fn("GitHub.pullRequest")((base, head) =>
          ask(
            read,
            HttpClientRequest.get("/pulls", { urlParams: { state: "open", base, head: `${owner}:${head}` } }),
            Schema.Array(PullRequestReply)
          ).pipe(Effect.map(flow(Arr.head, Option.map(pullRequest))))
        ),
        open: Effect.fn("GitHub.open")((draft) =>
          ask(
            write,
            HttpClientRequest.post("/pulls").pipe(HttpClientRequest.bodyJsonUnsafe(draft)),
            PullRequestReply
          ).pipe(Effect.map(pullRequest))
        ),
        update: Effect.fn("GitHub.update")((number, content) =>
          ask(
            write,
            HttpClientRequest.patch(`/issues/${number}`).pipe(HttpClientRequest.bodyJsonUnsafe(content)),
            Schema.Struct({ number: Schema.Int })
          ).pipe(Effect.asVoid)
        )
      })
    )
  )
}
