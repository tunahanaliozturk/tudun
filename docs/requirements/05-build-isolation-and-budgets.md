# 5. Build isolation and budgets

## In short

Each work item is built in its own copy of the repository, so nothing touches the files you are working on. Each build has a limit on time, rounds and cost, and stops when it reaches one.

## Why it exists

An agent editing your working directory while you are in it is a way to lose work. And an agent left alone on a hard problem can run for hours and spend real money without getting anywhere. Both have a plain fix: a separate place to work, and a limit.

## Who uses it and how

Mert is halfway through a change of his own when tudun picks up two issues. tudun creates two worktrees outside his checkout, one per issue, and builds in those. His uncommitted changes are untouched. One build gets stuck in a loop; after twenty minutes tudun stops it and comments on the issue that it ran out of time, with what it had tried.

## Requirements

### Isolation

- **BLD-1** Every item must be built in its own git worktree, on its own branch.
- **BLD-2** tudun must never change, stage or commit files in the user's main checkout.
- **BLD-3** The branch name must be derived from the item, and must be the same if the item is run again.
- **BLD-4** Items must be able to build at the same time without affecting each other. The number at once must be a setting.
- **BLD-5** A finished or abandoned worktree must be removed by tudun, or listed by a command that removes it. A worktree with unpushed commits must not be removed without saying so.
- **BLD-6** If the machine restarts mid-build, the next run must find the item, see how far it got, and either continue or report it. It must not start a second build beside the first.

### Budgets

- **BLD-7** Every build must have three limits: wall-clock time, number of build-and-review rounds, and cost.
- **BLD-8** The limits must have defaults and be changeable in the configuration, per repository and per risk class.
- **BLD-9** The limits must be enforced by tudun from outside the agent. An agent must not be able to extend its own budget.
- **BLD-10** When a limit is reached, tudun must stop the build, keep what was produced, and report to the source item which limit was hit and what state the work is in.
- **BLD-11** An item stopped by a budget must not be retried automatically.
- **BLD-12** Where cost cannot be measured for a runner, the cost limit must be reported as "not enforced for this runner", and the time limit must still apply.

## How we know it works

- *Given* uncommitted changes in the main checkout, *when* tudun builds an item, *then* `git status` in the main checkout is unchanged afterwards.
- *Given* two items, *when* they build at the same time, *then* each branch contains only its own change.
- *Given* a time limit of one minute and a build that needs more, *when* the minute passes, *then* the build stops, the branch keeps its commits, and the item carries a comment naming the time limit.
- *Given* a build interrupted by a restart, *when* tudun runs again, *then* there is still one worktree and one branch for that item.

## Out of scope

- Running builds in containers or virtual machines. Worktrees separate files, not processes. See [Safety](09-safety.md) for what that does and does not protect.
- Sharing a build cache between worktrees.

## Open questions

- Where worktrees live by default: beside the repository, or in a tudun folder under the user's home.
