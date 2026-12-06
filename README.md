<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo.svg" alt="tudun logo" width="96" height="96">
  </picture>
</p>

# tudun

A software factory that runs on your own machine. It reads your tickets, turns the well-written ones into reviewed pull requests, and never merges anything itself.

Coding agents are good at writing code and bad at knowing when a ticket is too thin to act on. tudun puts a process around them: a ticket has to pass a quality check before any agent sees it, a second model reviews what the first one wrote, your own lint, tests and scanners have to pass, and a person approves every pull request. Who approved, who refused and why are written down.

## Status

Nothing is built yet. This repository holds the design and the roadmap, and there is no release. The plan is in [docs/design.md](docs/design.md) and the milestones in [ROADMAP.md](ROADMAP.md).

## How it will work

1. **Read.** tudun pulls work items from where you keep them. Obsidian tasks and GitHub issues come first; Azure DevOps, Notion and Slack follow.
2. **Triage.** Each item is scored against a template: goal, acceptance criteria, scope, affected area. If something is missing, tudun writes the question back where the item came from and stops.
3. **Plan.** The agent writes a short plan before it writes code. Risky work waits for a person to approve the plan.
4. **Build.** The agent works in its own git worktree, within a time and cost budget.
5. **Check.** Your gates run as plain commands: lint, tests, secret scan, dependency audit. A failed gate means no pull request.
6. **Review.** A different model reviews the change against the standards kept in your repository.
7. **Hand over.** tudun opens a pull request with the evidence in it, or notifies you instead, depending on your settings.
8. **Record.** The approval or the refusal, and its reason, go into an append-only ledger.

## Rules it will not break

- **It never merges.** There is no merge call in the code, and no setting that adds one. `tudun doctor` checks that your branch protection requires a human review and tells you if it does not.
- **It never holds your credentials.** tudun drives the agent command-line tools you already installed and signed in to. It does not read or store their tokens.
- **Ticket text is data, not instructions.** Content from outside is passed to the agent marked as untrusted, and the agent runs with narrow permissions.
- **It cannot edit its own rules.** Standards, CI files and tudun's configuration are protected paths. An agent that tries to change them is stopped.

## Choosing models

Each role gets its own runner, so the model that reviews does not have to be the model that wrote the code.

```yaml
# .tudun/config.yml
roles:
  triage:    { runner: claude, model: haiku }
  developer: { runner: claude, model: sonnet }
  reviewer:  { runner: codex }
output: pr            # or: notify
plan_approval: risky  # always | risky | never
```

Runners are planned for Claude Code, Codex and GitHub Copilot, each through its own command-line tool, with API keys as a second way in. Whether your subscription allows this kind of use is between you and your provider; check their terms.

## Where the standards live

In your repository, next to the code, so they are versioned and reviewed like code:

```
AGENTS.md                  index: what is where
docs/architecture.md       structure and boundaries
docs/adr/                  decisions and their reasons
docs/standards/code.md
docs/standards/security.md
docs/standards/quality.md
.tudun/config.yml          roles, output, gates, budgets
.tudun/skills/             the factory's own skills
.tudun/ledger.jsonl        one record per work item
```

Anything a tool can measure is a gate and runs as a command. The reviewing model is left with what tools cannot measure: fit with the architecture, readability, design.

## What it will not do

- Merge or deploy.
- Run as a hosted service. There is no server and no account.
- Ship a web dashboard. The ledger and a Markdown report are the interface.
- Route or cache model calls. The provider tools already do that.

## The name

A [tudun](https://en.wikipedia.org/wiki/Tudun) was a title in the Turkic khaganates: the khagan's representative in a subject territory, who looked after affairs there and answered to the court. The tool does the same job on a smaller scale. It watches the work and reports; the decision stays with you. The logo is a diamond with one corner missing, and the dot in the gap is the person who approves.

## Documentation

| If you want to know | Read |
|---------------------|------|
| What each feature has to do, with examples | [docs/requirements/](docs/requirements/README.md) |
| How the parts fit together | [docs/design.md](docs/design.md) |
| Why a choice was made | [docs/adr/](docs/adr/README.md) |
| What gets built when | [ROADMAP.md](ROADMAP.md) |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports go through [SECURITY.md](SECURITY.md).

## Licence

[Apache-2.0](LICENSE).
