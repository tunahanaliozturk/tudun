# 2. Triage

## In short

Before any agent writes code, tudun checks whether the work item says enough to act on. If it does not, tudun asks for what is missing and stops. This is the feature the rest of tudun depends on.

## Why it exists

An agent given a vague ticket does not refuse. It guesses, and produces a confident change that solves a different problem. The cheapest moment to catch that is before the work starts, and the cheapest fix is a clear question to the person who wrote the ticket.

## Who uses it and how

Deniz opens an issue that says "login is slow, fix it". tudun reads it and finds no acceptance criterion and no hint of where the slowness is. It comments on the issue:

> This is not ready to build yet. Two things are missing:
> 1. How will we know it is fixed? For example: "login completes in under one second for a user with 50 roles".
> 2. Where is it slow: the page, the API call, or the database query?

Deniz edits the issue. On the next run triage passes it.

## Requirements

- **TRI-1** Every picked-up item must go through triage before planning or building.
- **TRI-2** Triage must check the item against a template with four parts: the goal, at least one acceptance criterion, the scope, and the affected area of the code.
- **TRI-3** The parts of the check that can be done without a model (is a section present, is a repository named) must be done without a model, and must give the same answer every time.
- **TRI-4** The judgement of whether the content is enough to act on may use a model, through the triage role.
- **TRI-5** Triage must end in exactly one verdict: *ready*, *needs information* or *out of scope*.
- **TRI-6** For *needs information*, tudun must write the specific questions to the source, name which template part each belongs to, and give an example of a good answer where it can.
- **TRI-7** An item waiting for information must be left alone until its text or comments change. tudun must not ask the same question twice.
- **TRI-8** Triage must refuse to pass work into a target repository that has no standards files (see [Standards and setup](08-standards-and-setup.md)), and must say that this is the reason.
- **TRI-9** The verdict and its reasons must be recorded in the ledger.
- **TRI-10** The template must be a file in the target repository that the user can edit.
- **TRI-11** Triage should finish in well under the time and cost of a build. It must have its own budget.

## How we know it works

- *Given* an item with no acceptance criterion, *when* triage runs, *then* the verdict is *needs information* and the question about acceptance criteria appears on the item.
- *Given* an item that was asked a question and has not changed, *when* tudun runs again, *then* no new comment is written.
- *Given* an item that was asked a question and has since been edited, *when* tudun runs again, *then* triage runs again on the new text.
- *Given* a complete item for a repository with no standards files, *when* triage runs, *then* the verdict is not *ready* and the reason names the missing files.
- *Given* the same item and the same template, *when* the model-free checks run ten times, *then* the result is the same ten times.

## Out of scope

- Rewriting the ticket for the user. tudun asks; the author answers.
- Estimating effort.

## Open questions

- How to measure the model's judgement. The plan is a fixed set of good and bad tickets and a published agreement rate, not a claim that it is always right.
