# Roadmap

Milestones are finished in order. A milestone is done when its "done when" line is true on a clean checkout, not when the code exists. Dates are left out on purpose.

## M0: repository and design

- README, licence, contribution and security policy, issue and pull request templates.
- Design document and the first decision records.

Done when: the design in [docs/design.md](docs/design.md) is accepted and marked as such.

**Done** on 2026-12-08.

## M1: skeleton and sources

- TypeScript project with strict settings, lint, tests and CI.
- Configuration file `.tudun/config.yml` with validation and clear errors.
- The `WorkItem` model and the source interface.
- Two sources: Obsidian tasks and GitHub issues.
- `tudun init` writes the standards skeleton into a repository.
- `tudun run --dry-run` lists what it would pick up and writes nothing.

Sources only read in this milestone. Writing a comment back and changing an item's state (SRC-1, SRC-4, SRC-11, SRC-13) are built in M2, with triage, which is the first thing that has something to say.

Done when: a dry run against a test vault and a test repository lists the same items a person would.

## M2: triage (done)

- `tudun triage` checks each work item against the ticket template: goal, acceptance criteria, scope, affected area, target repository.
- A thin ticket gets its questions written back to its source and is left alone until its text changes.
- Risk class from the paths a ticket names and the labels it carries.

The checks in this milestone use no model. The model's judgement of whether the content is enough, and its agreement rate, moved to M3, where the runner it needs is built ([ADR 0006](docs/adr/0006-triage-checks-structure-before-any-model.md)).

Done when: a fixed set of good and bad tickets is sorted the same way on every run of the deterministic checks.

## M3: runners and isolation

- Runner interface, with Claude Code, Codex and GitHub Copilot behind it.
- The triage role judges whether a structurally complete ticket says enough (TRI-4), and can find it out of scope.
- One git worktree per work item.
- Budgets: time, rounds and cost per item. Over budget means stop and report.
- Plan first: the plan is posted to the source, and waits for approval when the setting or the risk class says so.

Done when: the same ticket can be built by each runner without touching the main checkout, and a run that hits its budget stops cleanly. The triage role's verdicts on a fixed set of good and bad tickets are reported with their agreement rate.

## M4: gates, review and hand-over

- Gates run as commands from the configuration. A failed gate blocks the pull request.
- A reviewing role on a different runner, reading the standards from the repository.
- Pull request output with the source link, the plan, gate results and review findings. Notify-only output as the alternative.
- `tudun doctor` checks branch protection and refuses to pretend when it cannot tell.

Done when: an end-to-end run on a sample repository opens a pull request that carries its evidence, and no code path can merge it.

## M5: ledger and approvals

- Append-only ledger: source item, triage verdict, runners used, pull request, approver, refusal reason.
- A refusal sends the work back for one more round with the reason, then stops and reports. The number of rounds is a setting.
- The summary is written back to the source item.

Done when: every finished item in a test run has exactly one ledger record that matches what happened on the pull request.

## M6: hardening and first release

- Protected paths: standards, CI and tudun's own files cannot be changed by an agent.
- Untrusted-content handling for ticket text, with tests that try to break it.
- Documentation, a worked example repository, release notes.
- `v0.1.0`.

Done when: the injection tests fail on a build with the protection removed and pass with it in place.

## After the first release

Not ordered, and not promised.

- More sources: Azure DevOps work items, Notion databases, Slack threads.
- Learning from refusals: repeated refusal reasons become a proposed change to the standards, as a pull request a person approves.
- Splitting large tickets into child items written back to the source.
- External gates: any outside checker that runs as a command.
- `tudun report`: approval rate, refusal reasons, cost and rounds per item, as Markdown.
- Notification channels beyond the source itself.
- A CI mode that runs with API keys only.

## Not planned

Automatic merge or deploy, a hosted service, a web dashboard, accounts.
