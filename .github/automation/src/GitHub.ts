import { Array as Arr, Config, Context, Effect, flow, Layer, Option, Schedule, Schema } from "effect"
import { HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/http"

import { CommitReply, Comparison, PullRequestReply } from "./GitHubReply.ts"
import type { Content } from "./PullRequest.ts"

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
  error.pipe(
    Option.liftPredicate(HttpClientError.isHttpClientError),
    Option.flatMap(({ response }) => Option.fromUndefinedOr(response))
  )

const refuse =
  (request: HttpClientRequest.HttpClientRequest) =>
  (error: Failure): Effect.Effect<never, GitHubError> =>
    answer(error).pipe(
      Option.match({
        onNone: () => Effect.succeed({ status: Option.none<number>(), detail: error.message }),
        onSome: (response) =>
          response.text.pipe(
            Effect.orElseSucceed(() => error.message),
            Effect.map((detail) => ({ status: Option.some(response.status), detail }))
          )
      }),
      Effect.flatMap((fields) => GitHubError.make({ request: `${request.method} ${request.url}`, ...fields }))
    )

const settings = Config.all({
  api: Config.String("GITHUB_API_URL").pipe(Config.withDefault("https://api.github.com")),
  repository: Config.String("GITHUB_REPOSITORY"),
  owner: Config.String("GITHUB_REPOSITORY_OWNER"),
  token: Config.Redacted("GITHUB_TOKEN"),
  base: Config.String("BASE_BRANCH").pipe(Config.withDefault("master")),
  head: Config.String("GITHUB_REF_NAME")
})

const connection = Effect.gen(function* () {
  const { api, repository, token, ...branches } = yield* settings
  const write = (yield* HttpClient.HttpClient).pipe(
    HttpClient.mapRequest(
      flow(
        HttpClientRequest.prependUrl(`${api}/repos/${repository}`),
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
  return { ask, read, write, ...branches }
})

const make = connection.pipe(
  Effect.map(({ ask, base, head, owner, read, write }) => ({
    branch: ask(read, HttpClientRequest.get(`/compare/${base}...${head}`), Comparison).pipe(
      Effect.flatMap(({ commits, files }) =>
        Effect.forEach(commits, ({ sha }) => ask(read, HttpClientRequest.get(`/commits/${sha}`), CommitReply), {
          concurrency: 4
        }).pipe(Effect.map((found) => ({ changes: files, commits: found })))
      ),
      Effect.withSpan("GitHub.branch")
    ),
    pullRequest: ask(
      read,
      HttpClientRequest.get("/pulls", { urlParams: { state: "open", base, head: `${owner}:${head}` } }),
      Schema.Array(PullRequestReply)
    ).pipe(Effect.map(Arr.head), Effect.withSpan("GitHub.pullRequest")),
    open: Effect.fn("GitHub.open")(({ body, title }: Pick<Content, "body" | "title">) =>
      ask(
        write,
        HttpClientRequest.post("/pulls").pipe(HttpClientRequest.bodyJsonUnsafe({ title, body, head, base })),
        PullRequestReply
      )
    ),
    update: Effect.fn("GitHub.update")((number: number, content: Content) =>
      ask(
        write,
        HttpClientRequest.patch(`/issues/${number}`).pipe(HttpClientRequest.bodyJsonUnsafe(content)),
        Schema.Struct({ number: Schema.Int })
      ).pipe(Effect.asVoid)
    )
  }))
)

export class GitHub extends Context.Service<GitHub>()("GitHub", { make }) {
  static readonly layer = GitHub.make.pipe(Layer.effect(GitHub))
}
