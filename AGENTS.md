# Agent guide

LeetCode solutions in four languages. A push to a branch `solution/<slug>` opens and maintains its pull request.

```mermaid
---
config:
  treeView:
    showIcons: true
---
treeView-beta
    .github/
        assets/ ## sync.svg is the banner: a binary search on the phase of a Fourier drawing; PNG renders in .github/assets/png (not in Git)
        automation/ :::highlight ## Effect program that keeps the pull request of a solution branch correct; read its AGENTS.md
        workflows/
            checks.yml ## each push: commit messages, gate of the automation, lint of the workflows, build of each language
            solution.yml ## each push to solution/**: runs the automation
        commitlint.yml ## Conventional Commits and the type solution
        dependabot.yml ## weekly: packages of the automation, GitHub Actions
        README.md ## page that GitHub shows: two badges, the banner and one sentence
        zizmor.yml ## an action must have a pinned reference
    cpp/ ## CMake; src/<topic>/<approach>/<Name>.cpp
    java/ ## Gradle; src/main/java/<topic>/<approach>/<Name>.java
    python/ ## src/<topic>/<approach>/<Name>.py
    scala/ ## sbt; src/main/scala/<topic>/<approach>/<Name>.scala
    .gitignore
    AGENTS.md
    CLAUDE.md ## link to AGENTS.md
    LICENSE.md ## AGPL-3.0
    README.md ## link to AGENTS.md
```

## Add a solution

1. Make the branch `solution/<slug>` from `master`. The slug is the last part of the LeetCode problem address.
2. Add the file `<language root>/<topic>/<approach>/<Name>.<extension>`. The approach is `iterative` or `recursive`.
3. Use the commit subject `solution(leetcode): <add|update|remove> <approach> '<LeetCode title>'`. Use one commit for each action and approach.
4. Push the branch. The workflow `solution` sets the title, the body, the labels and the assignee of the pull request.
5. If the workflow fails, read its error annotation. It gives the correction. `.github/automation/AGENTS.md` lists each failure.

## Add a language

1. Add a root folder with its build files.
2. Add its layout to `SolutionFile` in `.github/automation/src/Solution.ts`.
3. Add a build job to `.github/workflows/checks.yml`.
