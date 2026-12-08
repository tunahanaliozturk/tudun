# Requirements

These documents say what tudun has to do, one feature per file. They are written to be read by someone who has not seen the code: a user deciding whether tudun fits, a contributor picking up a feature, or a reviewer checking that a change does what was asked.

[The design](../design.md) explains how the parts fit together. [The decision records](../adr/README.md) explain why a choice was made. These files say what "working" means.

## How to read a feature file

Every file has the same sections, in the same order:

- **In short**: two or three sentences. If you read nothing else, read this.
- **Why it exists**: the problem it solves.
- **Who uses it and how**: a short, concrete walk-through.
- **Requirements**: numbered statements. Each has an ID such as `TRI-3` so that issues, tests and pull requests can point at it.
- **How we know it works**: examples written as *given*, *when*, *then*. These become tests.
- **Out of scope**: what this feature deliberately does not do.
- **Open questions**: what is not decided yet.

Requirements use three words with fixed meanings:

- **must**: the feature is broken without it.
- **should**: expected, and leaving it out needs a written reason.
- **may**: allowed, not required.

## Features

| # | Feature | IDs | Milestone |
|---|---------|-----|-----------|
| 1 | [Work item sources](01-work-item-sources.md) | `SRC` | M1 |
| 2 | [Triage](02-triage.md) | `TRI` | M2 |
| 3 | [Planning and risk](03-planning-and-risk.md) | `PLN` | M2, M3 |
| 4 | [Runners and roles](04-runners-and-roles.md) | `RUN` | M3 |
| 5 | [Build isolation and budgets](05-build-isolation-and-budgets.md) | `BLD` | M3 |
| 6 | [Gates and review](06-gates-and-review.md) | `GAT`, `REV` | M4 |
| 7 | [Output, approval and the ledger](07-output-approval-and-ledger.md) | `OUT`, `LED` | M4, M5 |
| 8 | [Standards and setup](08-standards-and-setup.md) | `STD` | M1 |
| 9 | [Safety](09-safety.md) | `SAF` | M6, and every milestone before it |

Milestones are described in [the roadmap](../../ROADMAP.md).

## Words used in these files

- **Work item**: one piece of work to be done, wherever it is kept. A GitHub issue, a task in an Obsidian note, an Azure DevOps work item.
- **Source**: the place work items come from, and the part of tudun that talks to it.
- **Target repository**: the git repository where the work lands.
- **Runner**: the part of tudun that starts one agent tool (Claude Code, Codex, GitHub Copilot) and collects its result.
- **Role**: a job in the process: triage, developer or reviewer. Each role is given a runner in the configuration.
- **Gate**: a command that has to succeed before tudun hands work over, such as the test suite or a secret scanner.
- **Approver**: the person who approves or refuses the pull request. Always a person.
- **Ledger**: the file where tudun records what happened to each work item.
- **Run**: one pass of tudun over the work items it can see.

## Requirements that apply to every feature

- **ALL-1** tudun must never merge a pull request, and must have no setting that makes it do so.
- **ALL-2** tudun must never read, store or print a credential that belongs to the user.
- **ALL-3** Every command must say plainly what it did and what it did not do. A step that was skipped or could not run must be reported as that, never as a success.
- **ALL-4** Every command that changes something must have a dry-run form that shows what would change and changes nothing.
- **ALL-5** tudun must run on Windows, macOS and Linux.
- **ALL-6** Error messages must name what went wrong, where, and what the user can do about it.
- **ALL-7** tudun must work without a server, a database service or an account.

## Changing a requirement

A requirement changes in the same pull request as the code that changes the behaviour. An ID is never reused. A removed requirement keeps its line and its number, in this form:

> - **TRI-9** *Removed.* The verdict is now recorded by LED-2, so this repeated it.

When the meaning of a requirement changes, the reason goes in the changelog line for that change.
