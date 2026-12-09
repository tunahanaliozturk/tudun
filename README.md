<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo.svg" alt="tudun logo" width="96" height="96">
  </picture>
</p>

<h1 align="center">tudun</h1>

<p align="center">
  A software factory that runs on your own machine.<br>
  Tickets in, reviewed pull requests out. <strong>It never merges.</strong>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/flow-dark.png">
    <img src="docs/images/flow-light.png" alt="The tudun pipeline: read tickets, triage, plan, build, run gates, review, open a pull request, then a person decides. Unclear tickets get a question and stop. Failed gates and review findings go back to the build. Everything is written to a ledger." width="880">
  </picture>
</p>

Coding agents are good at writing code and bad at knowing when a ticket is too thin to act on. tudun puts a process around them: a ticket has to pass a quality check before any agent sees it, a second model reviews what the first one wrote, your own tests and scanners have to pass, and a person approves every pull request. Who approved, who refused and why are written down.

> **Status:** early. Two milestones are built: tudun reads its configuration, lists the work items you marked in an Obsidian vault and in GitHub issues, sets up the standards files, and triages each item against your ticket template, asking at the item for what is missing. Triage uses no model yet. tudun does not start an agent yet, and there is no release. See [ROADMAP.md](ROADMAP.md).

## Try what is built

You need Node 24 or later. There is no release yet, so run it from a clone:

```
git clone https://github.com/tunahanaliozturk/tudun
cd tudun && npm ci && npm run build
```

Then, in the root of a repository of your own:

```
node /path/to/tudun/dist/cli.js init            # writes the standards skeleton, overwrites nothing
node /path/to/tudun/dist/cli.js run --dry-run   # lists what it would pick up, writes nothing
node /path/to/tudun/dist/cli.js triage --dry-run   # says which items are ready, writes nothing
node /path/to/tudun/dist/cli.js triage          # asks at each thin item for what is missing
```

Name a source in `.tudun/config.yml` first; [docs/configuration.md](docs/configuration.md) shows how. With an Obsidian vault holding five tasks, two of them marked `#tudun`, the dry run prints:

```
Dry run: nothing was written and nothing was started.

Would pick up 1 work item:
  obsidian  Today.md#ec86375c
    Fix the login redirect #bug
    lands in: acme/shop

Incomplete, would be left alone (1):
  obsidian  Today.md#5946cb1f
    Health endpoint
    It names no target repository. Name one on the work item, or set `default_repository` in .tudun/config.yml.
```

`tudun triage` on a vault with one thin task and one complete task prints:

```
Triage of 2 work items:
  obsidian  a.md#18ce3228
    login is slow, fix it
    needs information: Goal, Acceptance criteria, Scope, Affected area
    risk: normal
  obsidian  a.md#4650bda5
    Add index
    ready
    risk: high
      It names the path db/migrations/005_orders_index.sql, which matches **/migrations/**.
```

and writes its questions beneath the thin task in the note. A second run changes nothing until the task is edited.

## Contents

- [Try what is built](#try-what-is-built)
- [The pipeline, step by step](#the-pipeline-step-by-step)
- [A thin ticket never reaches an agent](#a-thin-ticket-never-reaches-an-agent)
- [You choose the model for each job](#you-choose-the-model-for-each-job)
- [A person always decides](#a-person-always-decides)
- [Rules it will not break](#rules-it-will-not-break)
- [Where the standards live](#where-the-standards-live)
- [What it will not do](#what-it-will-not-do)
- [Documentation](#documentation)

## The pipeline, step by step

| Step | What happens | If it goes wrong |
|------|--------------|------------------|
| **Read** | tudun pulls the work items you marked for it. Obsidian tasks and GitHub issues first; Azure DevOps, Notion and Slack later. | An unreachable source is reported and the others carry on. |
| **Triage** | Each item is checked against a template: goal, acceptance criteria, scope, affected area. | tudun writes its questions on the item and stops. |
| **Plan** | The agent writes a short plan before any code. | Risky work waits until a person approves the plan. |
| **Build** | The agent works in its own git worktree, inside a time and cost budget. | Over budget means stop and report. |
| **Gates** | Your commands run: lint, tests, secret scan, dependency audit. | A failed gate means no pull request. |
| **Review** | A different model reads the change against the standards in your repository. | Findings go back to the build. |
| **Pull request** | Opened with the plan, the gate results and the findings in it. Or tudun only notifies you, if you prefer. | |
| **A person decides** | You approve, or refuse with a reason. | A refusal gets one more round, then tudun stops. |

## A thin ticket never reaches an agent

An agent given a vague ticket does not refuse. It guesses, and hands back a confident change that solves a different problem. tudun catches this before any work starts and asks the author, in the place the ticket lives.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/triage-dark.png">
    <img src="docs/images/triage-light.png" alt="A work item that says only 'Login is slow, please fix it' goes through triage. Goal and scope are present; the acceptance criterion and the affected area are missing. The verdict is 'needs information', and tudun writes its questions on the ticket." width="880">
  </picture>
</p>

The author answers on the ticket, and the next run picks it up again. tudun never asks the same question twice. Details: [requirements for triage](docs/requirements/02-triage.md).

## You choose the model for each job

The model that reviews does not have to be the model that wrote the code. Each role gets its own runner, and a runner is one of the agent tools you already have.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/roles-dark.png">
    <img src="docs/images/roles-light.png" alt="Three roles, triage, developer and reviewer, each mapped to an agent tool installed on your machine. In this example triage and developer use Claude Code with different models, and the reviewer uses Codex." width="880">
  </picture>
</p>

```yaml
# .tudun/config.yml
roles:
  triage:    { runner: claude, model: haiku }
  developer: { runner: claude, model: sonnet }
  reviewer:  { runner: codex }
output: pr            # or: notify
plan_approval: risky  # always | risky | never
```

Runners are planned for Claude Code, Codex and GitHub Copilot, each through its own command-line tool, with API keys as a second way in. Whether your subscription allows this kind of use is between you and your provider; check their terms. Details: [requirements for runners and roles](docs/requirements/04-runners-and-roles.md).

## A person always decides

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/approval-dark.png">
    <img src="docs/images/approval-light.png" alt="A pull request goes to a person. If they approve, they merge it themselves; tudun cannot. If they request changes with a reason, tudun does one more round and returns to the pull request. Every approval and refusal is written to the ledger." width="880">
  </picture>
</p>

There is no merge call in tudun's code and no setting that adds one. The honest limit: the agent needs permission to push branches, and on most hosts that permission could also merge. The real guarantee is branch protection that requires a human review, so `tudun doctor` checks for it and tells you plainly when it is missing. Details: [why tudun never merges](docs/adr/0003-never-merge.md).

## Rules it will not break

| Rule | What it means |
|------|---------------|
| **It never merges.** | No merge, no auto-merge, no setting for either. |
| **It never holds your credentials.** | tudun starts tools that are already signed in. It does not read or store their tokens. |
| **Ticket text is data, not instructions.** | Outside content reaches the agent marked as untrusted, and the agent runs with narrow permissions. |
| **It cannot edit its own rules.** | Standards, CI files and tudun's configuration are protected paths. A change that touches them is stopped. |
| **It does not pretend.** | A step that was skipped or could not run is reported as that, never as a success. |

## Where the standards live

In your repository, next to the code, so they are versioned and reviewed like code. People and agents read the same files.

```
AGENTS.md                  index: what is where
docs/architecture.md       structure and boundaries
docs/adr/                  decisions and their reasons
docs/standards/code.md
docs/standards/security.md
docs/standards/quality.md
.tudun/config.yml          roles, output, gates, budgets
.tudun/skills/             task-specific instructions for the agents
.tudun/ledger.jsonl        one record per work item
```

Anything a tool can measure is a gate and runs as a command. The reviewing model is left with what tools cannot measure: fit with the architecture, readability, design. This repository follows the same layout; see [docs/standards/](docs/standards/code.md).

## What it will not do

- Merge or deploy.
- Run as a hosted service. There is no server and no account.
- Ship a web dashboard. The ledger and a Markdown report are the interface.
- Route or cache model calls. The provider tools already do that.

## Documentation

| If you want to know | Read |
|---------------------|------|
| What each feature has to do, with examples | [docs/requirements/](docs/requirements/README.md) |
| How the parts fit together | [docs/design.md](docs/design.md) |
| Every setting and its default | [docs/configuration.md](docs/configuration.md) |
| Why a choice was made | [docs/adr/](docs/adr/README.md) |
| How code is written here | [docs/standards/](docs/standards/code.md) |
| What gets built when | [ROADMAP.md](ROADMAP.md) |

## The name

A [tudun](https://en.wikipedia.org/wiki/Tudun) was a title in the Turkic khaganates: the khagan's representative in a subject territory, who looked after affairs there and answered to the court. The tool does the same job on a smaller scale. It watches the work and reports; the decision stays with you. The logo is a diamond with one corner missing, and the dot in the gap is the person who approves.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports go through [SECURITY.md](SECURITY.md). The diagrams on this page are drawn by `node tools/render-diagrams.mjs`.

## Licence

[Apache-2.0](LICENSE).
