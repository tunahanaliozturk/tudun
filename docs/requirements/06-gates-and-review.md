# 6. Gates and review

## In short

Two checks stand between a finished build and a pull request. Gates are your own commands (tests, lint, scanners) and they must pass. Review is a second model reading the change against your written standards.

## Why it exists

"The agent says it works" is not evidence. Anything a tool can measure should be measured by that tool, every time, with no judgement involved. What is left over (does this fit the architecture, is it readable, is it the simple solution) needs a reader, and a reader other than the author.

## Who uses it and how

Zeynep's configuration lists four gates: `npm run lint`, `npm test`, a secret scanner and a dependency audit. After a build, tudun runs all four in the worktree. The tests fail. tudun gives the failure to the developer role, which fixes it, and the gates run again. They pass. The reviewer role then reads the diff with `docs/standards/` beside it and reports two findings. One is fixed in a second round; the other the developer role disagrees with, and it is listed in the pull request for Zeynep to judge.

## Requirements

### Gates

- **GAT-1** Gates must be commands listed in the configuration, each with a name.
- **GAT-2** tudun must run the gates itself, in the worktree. It must not accept an agent's statement that a gate passed.
- **GAT-3** A gate passes when its command exits with zero and fails otherwise.
- **GAT-4** Every gate must run to completion and be reported, even after an earlier one failed, unless the configuration says to stop at the first failure.
- **GAT-5** A gate that could not be started (the command is missing, it timed out) must be reported as *did not run*, and must count as a failure.
- **GAT-6** A failed gate must block the pull request. There must be no flag to open one anyway.
- **GAT-7** The output of a failed gate must be given to the developer role for another round, within the round budget.
- **GAT-8** Each gate's name, result, duration and the last lines of its output must be included in the pull request and the ledger.
- **GAT-9** A repository with no gates configured must produce a clear warning on every run and in every pull request.
- **GAT-10** Gates must each have a time limit.

### Review

- **REV-1** After the gates pass, the reviewer role must review the change.
- **REV-2** The reviewer must be given the diff, the approved plan, the source item and the standards files of the target repository.
- **REV-3** Each finding must name a file and line, state the problem, give a severity (*must fix*, *should fix*, *note*), and name the standard it rests on where there is one.
- **REV-4** The reviewer must not change files.
- **REV-5** *Must fix* findings must go back to the developer role, within the round budget. After a fix, the gates must run again before the next review.
- **REV-6** Findings that remain when the rounds run out, and findings the developer role disputes, must be listed in the pull request with both sides.
- **REV-7** A high-risk item should be reviewed by a second reviewer on a different runner where one is configured.
- **REV-8** The reviewer must not be asked to check what a gate already checks.

## How we know it works

- *Given* a build whose tests fail, *when* the gates run, *then* no pull request is opened and the developer role receives the test output.
- *Given* a gate whose command does not exist, *when* the gates run, *then* it is reported as *did not run* and the pull request is blocked.
- *Given* a *must fix* finding, *when* the developer role changes the code, *then* the gates run again before the reviewer sees the new diff.
- *Given* an unresolved finding at the end of the rounds, *when* the pull request is opened, *then* the finding and the developer role's answer both appear in it.
- *Given* an agent that reports "all tests pass" while the test command exits non-zero, *when* the gates run, *then* the gate is recorded as failed.

## Out of scope

- Shipping gates. tudun runs your commands and brings none of its own.
- Replacing human review. The reviewer role prepares the pull request; a person still approves it.

## Open questions

- Whether gates may be run in parallel.
- How to tell a flaky gate from a failing one. For the first release a gate that fails is a failed gate.
