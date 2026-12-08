# Design

Status: **accepted** on 2026-12-08. The first milestone (configuration, sources, `tudun init`, the dry run) is built; the rest is not. Parts marked *open* are not decided, and each is settled by a decision record when its milestone is built.

This document explains how the parts fit together. What each part has to do, with examples, is in [requirements/](requirements/README.md).

## Intent

People who use coding agents end up doing the same supervision by hand: deciding whether a ticket is clear enough, pointing the agent at the standards, checking the result, asking for a second opinion, opening the pull request. tudun does that supervision as a fixed process, on the user's own machine, and leaves the one decision that matters, the merge, with a person.

It is open source and meant to be useful to anyone who keeps tickets somewhere and has an agent tool installed.

## Goals

- A thin ticket is caught before an agent spends time on it, and the missing part is asked for where the ticket lives.
- The model that reviews can be a different one from the model that wrote the code, chosen per role.
- Standards live in the target repository and are the single thing agents and people both read.
- Every finished item leaves a record of what was done, by which runner, who approved or refused, and why.
- Setup is one command and needs no server and no account.

## Non-goals

- Merging or deploying.
- A hosted service, a dashboard, user accounts.
- Routing, caching or metering model calls.
- Replacing the ticket tracker. tudun reads and comments; it does not become the tracker.

## Anti-goals

These would make tudun a failure even if it worked:

- A pull request merged without a person approving it.
- A token or key belonging to the user read, stored or logged by tudun.
- A ticket's text changing what tudun or the agent is allowed to do.
- A green result that hides a gate that did not run.

## Constraints

- It runs where the user's agent tools are installed and signed in. That is the user's machine.
- Subscriptions are used only through the provider's own command-line tool, on the user's machine. Whether a provider permits that is for the user to check. API keys are the other way in.
- The agent needs permission to push branches, and on most hosts that permission is also enough to merge. tudun cannot remove it. The real guarantee is branch protection on the host, so tudun checks for it and says so when it is missing.

## Approaches

Three ways to build it were considered.

**1. One process, state in files (chosen).** A command-line tool. `tudun run` does one pass, `tudun watch` repeats it on an interval. State is files in `.tudun/`: one JSON file per work item in flight and an append-only ledger. Sources are polled.
It costs a slower reaction than webhooks and a ceiling on how many items run at once on one machine. It buys the smallest install there is, state a person can read and fix with a text editor, and nothing to keep running.

**2. A daemon with a database and webhooks.** A long-running service with SQLite, receiving events from the hosts. It reacts at once and scales further, but webhooks need a public address or a tunnel, and a service needs installing, upgrading and watching. That is a lot to ask of someone who wants to try the tool on one repository.

**3. A GitHub App or a CI-native tool.** Runs where the code is hosted. Easy to adopt for GitHub users, but it ties the tool to one host, cannot use a subscription signed in on the user's machine, and puts the user's keys on someone else's runner.

The first is chosen because the people this is for are single developers and small teams on their own machines. The second can grow out of the first later without changing the interfaces below. A CI mode with API keys is on the roadmap as an addition, not as the base.

## Shape

```
source  ->  triage  ->  plan  ->  build  ->  gates  ->  review  ->  output
                |                                           |          |
           question back                              findings back   ledger
```

### Sources

A source knows how to list work items, write a comment or a flag on one, and update its state. The core sees only this:

```ts
interface WorkItem {
  id: string;            // stable within its source
  source: string;        // "obsidian", "github", ...
  title: string;
  body: string;          // untrusted text
  labels: string[];
  url?: string;
  repository?: string;   // where the work lands
}
```

Which items tudun picks up is opt-in: a label on an issue, a tag on a task. It never takes everything it can see.

First release: Obsidian (Markdown files in a vault) and GitHub issues. Slack is different in kind, since a message is free text and not a record, so a Slack item goes through triage to become a proper ticket before anything else happens.

### Triage

Two parts. The deterministic part checks structure: are the sections of the template present, is there at least one acceptance criterion, is a repository named. The model part judges whether the content is enough to act on. The verdict is one of *ready*, *needs information* (with the questions) or *out of scope*. Questions are written to the source and the item is left until its text changes.

Triage also assigns a risk class from the paths the item is likely to touch. The list of risky paths is in the configuration.

### Runners

A runner takes a task, a working directory and the rules, and returns a result. Each runner wraps one command-line tool and starts it as a child process. Roles (`triage`, `developer`, `reviewer`) are mapped to runners in the configuration.

*Open:* how much of each tool's permission model can be set from the outside, and what the common subset is.

### Build

One git worktree per item, on a branch named after it. The agent writes a plan first. With `plan_approval: always`, or `risky` and a high risk class, tudun posts the plan to the source and waits. Budgets for time, rounds and cost are enforced by tudun, outside the agent.

### Gates

Gates are commands listed in the configuration, run by tudun and not by the agent. A gate that fails, or that could not be run, blocks the output and is reported as such. There is no way to mark a gate as optional after the fact.

### Review

The reviewing role reads the diff and the standards documents and returns findings. Findings go back to the developer role for a bounded number of rounds. What is left unresolved is listed in the pull request.

### Output

Either a pull request or a notification, by setting. The pull request body carries the source link, the plan, the gate results and the review findings. tudun has no code that merges.

### Ledger

`.tudun/ledger.jsonl`, append-only, one record per item: source, triage verdict, runners and models, branch, pull request, gate results, approver, refusal reason, rounds, cost where the runner reports it. Approvals and refusals are read from the host's review records; tudun does not keep its own copy of who may approve.

A refusal sends the item back for one more round with the reason attached, then stops. The number of rounds is a setting and defaults to one.

## Standards in the target repository

`tudun init` writes a skeleton: `AGENTS.md` as the index, `docs/architecture.md`, `docs/adr/`, and `docs/standards/` for code, security and quality. `AGENTS.md` was picked because more than one agent tool reads it without extra setup. Triage refuses to pass work into a repository that has no standards files.

## Security

- **Untrusted text.** Ticket bodies and comments are passed to the agent as marked data. *Open:* the exact framing, and tests that show it holds.
- **Narrow permissions.** No network access for the build unless the configuration allows a host, and no access to secrets.
- **Protected paths.** Standards, CI definitions and `.tudun/` cannot be changed in a work item. A diff that touches them stops the run.
- **No credentials.** tudun starts tools that are already signed in. It does not read their token stores.

## What is left to whoever builds it

Library choices, the exact configuration schema, the wording of the ticket template, file layout inside `.tudun/`, and how a run is resumed after the machine restarts.

## Open questions

- The common permission subset across runners (see Runners).
- Whether the ledger is committed to the repository or kept out of it. Committed is easier to audit and noisier in history.
- How cost is recorded when a runner does not report it.
