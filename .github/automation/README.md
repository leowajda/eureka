# Automation

An [Effect](https://effect.website) program for [Bun](https://bun.com), made from the [Katagami](https://github.com/leowajda/katagami) template. It keeps the pull request of a branch `solution/<slug>` correct.

| Command       | What it does                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------ |
| `bun start`   | Runs one sync. It reads the environment variables of a GitHub Actions job                        |
| `bun check`   | Checks the format, the types, the rules, the dead code and the architecture, then runs the tests |
| `bun run fix` | Applies the safe fixes of Oxlint, then formats                                                   |

A dry run from a clone, on the branch `solution/<slug>` that is on GitHub:

```sh
GITHUB_REPOSITORY=leowajda/eureka GITHUB_REPOSITORY_OWNER=leowajda GITHUB_REF_NAME="$(git branch --show-current)" \
  GITHUB_TOKEN="$(gh auth token)" DRY_RUN=true bun start
```

`AGENTS.md` describes the model, the failures and the rules of the code. `.oxlintrc.json` gives the reason for each rule exception.
