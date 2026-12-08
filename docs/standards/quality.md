# Quality standard

What has to be true before a change is finished. The gates in CI check what a tool can check; this file covers the rest.

## Tests

- **Q-1** A change in behaviour comes with a test that fails without it. Write the test first and watch it fail. For code that already exists without a test, break the code for a moment and watch the new test catch it.
- **Q-2** A test name is a sentence about behaviour: `asks for an acceptance criterion when the work item has none`. A reader should learn what the code does from the list of test names.
- **Q-3** One reason to fail per test. Several assertions about the same outcome are fine; assertions about different behaviours are different tests. Arrange, act, assert, in that order, with a blank line between.
- **Q-4** Test behaviour through the module's public surface, meaning what other modules call. A helper that is exported only so a test can reach it is not public surface. A test that breaks when code is tidied without changing behaviour is a bad test.
- **Q-5** Use real values and small fakes passed in from outside. Mock only what crosses the process boundary, and only at that boundary.
- **Q-6** Tests name the requirement they prove where there is one, as a comment above the test: `// TRI-7`.
- **Q-7** No test depends on another test, on the order of tests, on the clock, on the network, or on what is installed on the machine.
- **Q-7a** The thin adapters at the edge (starting a process, the file system, the clock) get a few tests against the real thing. They live in `*.edge.test.ts`, use a temporary directory of their own, and start no program other than the Node binary that is running the tests.
- **Q-8** A flaky test is a bug. Fix it or delete it the day it is found. Never retry it into passing, and never loosen its assertion until it passes.
- **Q-8a** A test file sits beside the code it tests and is named after it: `triage.ts`, `triage.test.ts`.

## The gates

Every pull request must pass, with no warnings:

1. Formatting.
2. Lint.
3. Type check, strict.
4. Tests.
5. A search for the forbidden calls in [C-27](code.md#things-that-are-never-allowed).

Warnings fail the build. A rule is turned off for one line with a comment that says why, never for a file or the project.

## Evidence

- **Q-9** "It works" means a command was run and its output was read. Say which command.
- **Q-10** What was not checked is said plainly in the pull request.
- **Q-11** A claim about speed or cost comes with the measurement and how to repeat it.

## Documents

- **Q-12** A change in behaviour updates the matching file in [requirements](../requirements/README.md) in the same pull request and names the IDs it touches.
- **Q-13** A choice that would be expensive to change gets a [decision record](../adr/README.md).
- **Q-14** User-visible changes go in the changelog, written for a user.

## Review findings

A finding has one of three severities. The words are the ones in requirement REV-3.

- **must fix**: it breaks one of the four rules in [AGENTS.md](../../AGENTS.md), any rule in [security.md](security.md), or it makes the code do the wrong thing. The change cannot be handed over with it.
- **should fix**: it breaks a rule in [code.md](code.md) or in this file and a reader will stumble on it. Leaving it needs a written reason.
- **note**: worth knowing, no action required.

A reviewer does not report what a gate already checks, such as formatting.

## Size

- **Q-15** One concern per pull request. If the description needs the word "also", split it.
