# Quality standard

What has to be true before a change is finished. The gates in CI check what a tool can check; this file covers the rest.

## Tests

- **Q-1** A change in behaviour comes with a test that fails without it. Run the test against the old code once and watch it fail.
- **Q-2** A test name is a sentence about behaviour: `asks for an acceptance criterion when the work item has none`. A reader should learn what the code does from the list of test names.
- **Q-3** One reason to fail per test. Arrange, act, assert, in that order, with a blank line between.
- **Q-4** Test behaviour through the module's public surface. A test that breaks when code is tidied without changing behaviour is a bad test.
- **Q-5** Use real values and small fakes passed in from outside. Mock only what crosses the process boundary, and only at that boundary.
- **Q-6** Tests name the requirement they prove where there is one: `// TRI-7`.
- **Q-7** No test depends on another test, on the order of tests, on the clock, on the network, or on what is installed on the machine.
- **Q-8** A flaky test is a bug. Fix it or delete it the day it is found; never retry it into passing.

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

## Size

- **Q-15** One concern per pull request. If the description needs the word "also", split it.
