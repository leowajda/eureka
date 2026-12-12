import { expect } from "bun:test"

import { Array as Arr, Effect, Schema } from "effect"

import { commit, CommitReply } from "../src/GitHubReply.ts"
import { Problem } from "../src/Problem.ts"
import { solve } from "../src/Solution.ts"
import history from "./fixtures/history.json"
import { it } from "./lib/effect.ts"

const History = Schema.Array(Schema.Struct({ question: Problem, commit: CommitReply }))

it.effect("the rules accept each real solution commit, except the three with a wrong approach", () =>
  Effect.gen(function* () {
    const entries = yield* Schema.decodeUnknownEffect(History)(history)
    const [correct, wrong] = yield* Effect.partition(entries, (entry) => {
      const state = commit(entry.commit)
      return solve(entry.question, { changes: state.changes, commits: [state] })
    })
    expect(correct).toHaveLength(99)
    expect(Arr.map(wrong, (failure) => failure.message)).toEqual(
      Arr.map(
        [
          "b3be5c4dc0bac0944c354c624a8b8204fe0c395b",
          "e1ba8ff4494964d55d73b34c0aa27b1602f02d8e",
          "46788fa0007ab3264472ff76249591c2e7c3fe7d"
        ],
        (sha) =>
          `Commit ${sha} has the subject "solution(leetcode): add recursive 'Predict the Winner'". Its changes need "solution(leetcode): add iterative 'Predict the Winner'".`
      )
    )
  })
)
