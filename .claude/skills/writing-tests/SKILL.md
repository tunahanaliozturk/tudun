---
name: writing-tests
description: Use when adding or changing a test in tudun, when changing behaviour that needs a test, when asked to raise coverage, or when a test fails only sometimes. Symptoms include tests written after the code and never seen failing, names like `test1` or `should work`, several behaviours checked in one test, real processes, timers or the clock inside a unit test, and a flaky test made green by loosening it.
---

# Writing tests

A test in tudun is documentation that runs. A reader should learn what the code does from the list of test names, each test should fail for one reason, and a test should keep passing when the code is tidied without changing behaviour. The rules are [Q-1 to Q-8 in the quality standard](../../../docs/standards/quality.md#tests). This skill is the order to apply them in.

The examples use `node:test` and `node:assert/strict` because the test runner is not chosen yet. The shape matters, not the runner.

## Steps

1. **Find the behaviour.** Open the requirement file in [docs/requirements](../../../docs/requirements/README.md). Its "How we know it works" examples are your test list. Note the requirement ID. If you are asked for coverage, still start here: cover behaviours, not lines.
2. **Write the test names first**, as sentences about behaviour ([Q-2](../../../docs/standards/quality.md#tests)): `reports a gate whose command cannot be started as did not run`. One behaviour per name. If the name needs "and", it is two tests.
3. **Write one test and watch it fail** ([Q-1](../../../docs/standards/quality.md#tests)). For new behaviour, the test comes before the code: run it against the old code and read the failure. It must say the behaviour is missing, not that an import or type is wrong. Only when the code already existed before your task, break it for a moment (invert the condition), watch the test fail, then put it back.
4. **Shape the test** as arrange, act, assert, with a blank line between ([Q-3](../../../docs/standards/quality.md#tests)). One call in the act step. Compare the whole result with `assert.deepEqual` instead of picking fields out with casts. Put the requirement ID in a comment above the test ([Q-6](../../../docs/standards/quality.md#tests)).
5. **Keep the edges out.** Processes, the clock, timers and the network are passed in as small fakes ([Q-5](../../../docs/standards/quality.md#tests), [C-17](../../../docs/standards/code.md#structure)). If the code reaches for `spawn` or `Date.now()` itself, add a parameter for it; that change is part of the work. Each test that touches files gets its own temporary directory ([Q-7](../../../docs/standards/quality.md#tests)).
6. **Test through the public surface** ([Q-4](../../../docs/standards/quality.md#tests)). Call what other modules call. An exported helper whose only caller is in its own module is not public surface: test it through that caller, so the helper can be renamed or merged without touching a test.
7. **Make it pass, run the whole suite, and report** the command you ran, that you saw the test fail first, and what you did not check ([Q-9, Q-10](../../../docs/standards/quality.md#evidence)).

## Example: GAT-5, a gate that cannot be started

Before. Written after the code, never seen failing, and it starts a real process and reads the clock:

```ts
test("GAT-5: missing command", async () => {
  const started = Date.now();
  const [r] = await runGates([{ name: "ghost", command: "no-such-cmd", args: [], timeoutMs: 5000 }], process.cwd());
  assert.equal(r.outcome, "did-not-run");
  assert.match((r as { reason: string }).reason, /could not be started/);
  assert.ok(Date.now() - started < 10_000);
  assert.equal(allGatesPassed([r]), false);
});
```

After. The process start is passed in, so the edge (which owns `spawn` and the clock) is the only place a real process runs:

```ts
// src/gates/run-gates.ts (the seam the test needs)
export type ProcessOutcome =
  | { kind: "exited"; exitCode: number; output: string; durationMs: number }
  | { kind: "couldNotStart"; reason: string }
  | { kind: "timedOut"; afterMs: number };

export type StartProcess = (gate: GateConfiguration, worktree: string) => Promise<ProcessOutcome>;
```

```ts
// src/gates/run-gates.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { runGates, type ProcessOutcome } from "./run-gates.ts";

const lintGate = { name: "lint", command: "npm", args: ["run", "lint"], timeoutMs: 60_000 };

function processThatEnds(outcome: ProcessOutcome) {
  return async () => outcome;
}

// GAT-5
test("reports a gate whose command cannot be started as did not run", async () => {
  const startProcess = processThatEnds({ kind: "couldNotStart", reason: "npm was not found" });

  const results = await runGates([lintGate], { worktree: "/work/GH-12", startProcess });

  assert.deepEqual(results, [{ name: "lint", outcome: "didNotRun", reason: "npm was not found" }]);
});

// GAT-5
test("reports a gate that runs past its time limit as did not run", async () => {
  const startProcess = processThatEnds({ kind: "timedOut", afterMs: 60_000 });

  const results = await runGates([lintGate], { worktree: "/work/GH-12", startProcess });

  assert.deepEqual(results, [{ name: "lint", outcome: "didNotRun", reason: "timed out after 60000 ms" }]);
});
```

"A gate that did not run counts as a failure" is a third test with its own name. The real `StartProcess` gets a few tests of its own that start `process.execPath` (Node itself, which is always there), never a tool that may not be installed.

## A test that fails only sometimes

A flaky test is a bug ([Q-8](../../../docs/standards/quality.md#tests)). Find the cause before changing anything. Make it fail on purpose: give two records the same time, run two tests on the same file, run the test alone and in reverse order. Then remove the cause (pass the clock in, give each test its own directory, remove the shared state). If you cannot find it, delete the test and say so. Never retry, sleep, or loosen the assertion until it passes.

## When you are tempted to skip a step

| What you hear yourself say | The answer |
|---|---|
| "CI is waiting, I'll skip watching it fail." | Watching it fail is one run. A test never seen failing may test nothing. |
| "It passes, so it works." | It passed before your change too. Show the run where it failed. |
| "Coverage is what was asked for." | Coverage comes from behaviour tests. Lines covered by tests nobody can read are not worth the release. |
| "This looks like a bug, I'll pin it in a test so a change is deliberate." | A test that locks in a probable bug tells the next reader it is wanted. Report it and ask; do not test it. |
| "`<` flakes, `<=` passes." | Then the test no longer proves order. Pass a clock in and assert the exact time. |
| "Spawning a missing command is close enough to a fake." | It depends on the machine's PATH and is slow. Pass the process start in. |

## Common mistakes

- Several behaviours in one test, or a loop over cases with one name. Each case gets its own sentence.
- Casting a union (`r as { reason: string }`) to reach a field, or folding checks into `assert.ok(a && b && c)`. Compare the whole value with `assert.deepEqual` instead; its failure message shows what differed.
- Writing the code first and then breaking it to see the test fail. That is the fallback for code that already existed, not for code you are writing.
- Asserting on elapsed time with `Date.now()` in a unit test.
- Calling an internal helper directly because it happens to be exported.
- Saying a flaky test is fixed because it passed thirty times locally, when it also passed thirty times before.
