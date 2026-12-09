# 1. Work item sources

## In short

tudun reads work from wherever you already keep it, and writes its questions and results back to the same place. It only touches the items you have marked for it.

## Why it exists

People keep tickets in different places: a tracker, a notes app, a chat thread. A tool that insists on one place gets used by the people who happen to use that place. tudun treats the tracker as a detail behind one small interface, so adding a new one does not change the rest.

## Who uses it and how

Ayla keeps her tasks in an Obsidian vault and her team's bugs in GitHub issues. She adds the tag `#tudun` to two tasks and the label `tudun` to one issue. On the next run tudun picks up exactly those three. One of them is unclear, so tudun writes a question under the task in her note. She answers it there, and the next run continues.

## Requirements

- **SRC-1** A source must be able to list work items, add a comment to one, and change its state.
- **SRC-2** tudun must only pick up items the user has marked, with a label or tag named in the configuration. Unmarked items must be ignored.
- **SRC-3** Every item must be turned into the same internal shape (id, source, title, body, labels, link, target repository) before any other part of tudun sees it.
- **SRC-4** Anything tudun says about an item (a question, a plan, a summary) must be written back to the place the item came from.
- **SRC-5** An item must be handled once. A second run must not start the same item again while the first is in flight or finished.
- **SRC-6** The first release must include two sources: Obsidian tasks and GitHub issues.
- **SRC-7** If a source cannot be reached, tudun must report it and carry on with the other sources.
- **SRC-8** An item must name its target repository, or the configuration must give a default. An item with neither must be reported, not guessed.
- **SRC-9** Adding a source must not require a change outside that source's own code and the list of known sources.

### Obsidian

- **SRC-10** A task is an open Markdown checkbox line (`- [ ]`) carrying the configured tag. Its body is the indented text beneath it, or, when there is none, the note it links to. A checked task is finished work and must not be read.
- **SRC-14** A task names its target repository with `[repository:: owner/name]` on the task line or in its body. A value that is not written `owner/name` must be reported as incomplete, like a missing one (SRC-8).
- **SRC-15** A task must keep the same id when lines are added or removed above it in the note. The id is the note's path with the task's block id (`^abc123`) when it has one, and otherwise with a short hash of its title. Two tasks in one note with the same title and no block id are told apart by their order, so their ids are stable only while that order stays; give such tasks a block id. *Open:* whether tudun should refuse them instead, decided with SRC-5 in M3.
- **SRC-11** tudun must write its comments as indented lines beneath the task, and must not change any other line in the note.

### GitHub issues

- **SRC-12** An item is an open issue carrying the configured label, in one of the repositories named in the configuration. Its target repository is the one the issue is in.
- **SRC-16** GitHub must be reached only through the `gh` command-line tool the user has signed in to ([ADR 0005](../adr/0005-github-through-its-own-command-line-tool.md)). When `gh` is missing, not signed in, or returns something tudun does not understand, the source must be reported as unreachable.
- **SRC-17** A repository with 200 or more marked open issues must be reported as not read. tudun must not read the first 200 and present them as all there is.
- **SRC-13** tudun must write its comments as issue comments, and must mark progress with labels, not by editing the issue text.

## How we know it works

- *Given* a vault with five tasks of which two carry the tag, *when* tudun runs, *then* it lists those two and no others.
- *Given* an item already in flight, *when* tudun runs again, *then* no second build starts for it.
- *Given* GitHub cannot be reached, *when* tudun runs, *then* the Obsidian items are still handled and the report names GitHub as unreachable.
- *Given* a task with no target repository and no default, *when* tudun runs, *then* the item is reported as incomplete and nothing is built.

## Out of scope

- Creating work items on the user's behalf. tudun comments on items; it does not invent them. (Splitting a large item into children is a later feature.)
- Syncing items between sources.

## Built so far

M1 builds the reading half: SRC-2, SRC-3, SRC-6 to SRC-10, SRC-12 and SRC-14 to SRC-17. M2 builds writing back: SRC-1 in full, SRC-4, SRC-11 and SRC-13. In an Obsidian note tudun writes one quote block beneath the task, from a line starting `> **tudun:**` to the line `> <!-- /tudun -->`, replaces that block on the next update, and removes it when the task becomes ready. A quote you write beneath it is yours and stays. On a GitHub issue it sets one of the labels `tudun: needs information`, `tudun: ready` and `tudun: out of scope`, and adds a comment. A state label that exists already is left as the team made it. What tudun wrote itself is left out when the item is read again. Handling an item once (SRC-5) is built in M3, with the first code that starts work.

## Open questions

- Sources after the first release (Azure DevOps, Notion, Slack) need their own sections here before they are built. A Slack message is free text and not a record, so it will need a step that turns it into a proper item first.
