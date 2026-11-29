# Eureka

## Architecture

- `java/`, `scala/`, `python/`, `cpp/`: solution trees + per-language build files.
- `automation/`: Python CLI used by CI/CD.
- `.github/automation/targets.yml`: language registry.
- `.github/automation/solution-actions.yml`: PR title action labels.
- `solution-pr.yml`: opens and comments on pull requests for `solution/<slug>` branches.
- `validate-repository.yml`: lint, tests, compile/build checks.

## Add A Language

1. Add a new root folder with its own buildable source layout.
2. Add one entry to `.github/automation/targets.yml`:
   `language`, `path_prefix`, `path_glob`.
3. Add validation/build steps to `.github/workflows/validate-repository.yml`.
4. Keep solution files under the target path and commit them with `solution(...)`.
