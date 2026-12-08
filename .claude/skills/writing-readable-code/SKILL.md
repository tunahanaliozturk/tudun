---
name: writing-readable-code
description: Use when writing or changing TypeScript in tudun, including new modules, functions and types, code that reads outside data such as model output, configuration or the ledger, and tasks phrased as "keep it practical", "we need it today" or "make it easy to swap later".
---

# Writing readable code

The reader of tudun's code is a newcomer who reads a file top to bottom and has nobody to ask. Write for that reader at the moment you write, not in a later cleanup. Most unreadable code starts with the wrong shape: one function that both decides and does, a result type with optional fields, a check that ends in `as`. Get the types and the split right first and the rest follows. The rules are in [docs/standards/code.md](../../../docs/standards/code.md); this skill says when to apply which.

## Steps, in order

1. **Name things in the glossary's words.** A work item, a gate, a runner, the ledger ([C-1](../../../docs/standards/code.md#names), [glossary](../../../docs/requirements/README.md#words-used-in-these-files)). A triage verdict is `ready`, `needsInformation` or `outOfScope` everywhere, never a synonym like `actionable` or `declined`. Write full words, even for loop variables and callbacks: `gate`, `result`, `question`, not `g`, `r`, `q` (C-2). Functions are verbs, so `clipText`, not `clip`, `text` or `safe` (C-3).
2. **Write the types before the functions.** For every result or state, list the cases first. Each case becomes one member of a union and carries only the fields it has (C-12). If a field is "only set when it failed", it belongs to the failed case. A gate that could not start is its own case, not `failed` with a `reason` (C-22, GAT-5).
3. **Check outside data once, at the edge.** Model output, files and command output enter as `unknown` (C-11). The checking function returns the typed value it built field by field. It does not check three fields and then cast the whole object (C-13). Bad input is an answer the caller has to handle: return it in the type, or say in the documentation that the function throws (C-10, C-23).
4. **Split coordinating from doing.** Write the top function as a short list of steps that reads like the requirement. Each step is a function with one job (C-5, C-6). Anything that touches the file system, a process, the console or the clock is passed in from outside. The logic in between takes values and returns values (C-17). Any function with more than three parameters, private helpers included, takes one named object (C-8).
5. **Handle every error you catch.** A `catch` either does something about the error or throws again with context added (C-21). An empty `catch {}` or `.on("error", () => {})` is not allowed. If ignoring is truly right, the catch tests for that one case and a comment says why.
6. **Do not build for a later that is not in the roadmap.** No interface, class or factory with a single implementation (C-18). Write the plain function. When the second use arrives, extracting an interface takes ten minutes.
7. **Read it as a stranger.** Read the file from the top without your memory of writing it. Stop at every place where you had to work something out, then rename, split or add a "why" comment ([before you call it done](../../../docs/standards/code.md#before-you-call-it-done)). Then run the checklist below.

## Firm rules and the excuses for breaking them

| Excuse | Answer |
|--------|--------|
| "We will move to SQLite one day, so I added a `Ledger` interface and a `FileLedger` class." | C-18. One implementation is not an abstraction. Export `appendLedgerRecord` and `readLedgerRecords`. A swap later changes two functions. |
| "I checked the fields that matter, so `parsed as LedgerRecord` is safe." | The fields you did not check are now typed as if you had. Build the record from checked fields, or return it as corrupt. |
| "The process is already gone, so the error does not matter." | Then check for that error code and rethrow the rest. Say why in one line. |
| "We need it today, so writing the ledger and printing inside `runGates` is practical." | It makes `runGates` untestable without a disk and hides two side effects in a function named for a third. Return the results and let the caller write and print. |

## Example: running gates

Before (shape from a baseline run, trimmed). One function runs processes, decides, writes the ledger and prints. The result type allows a "passed" gate with a failure reason.

```ts
interface GateResult {
  name: string;
  status: "passed" | "failed" | "timeout";
  exitCode: number | null;
  reason?: string; // set when it "failed" without running
}

export async function runGates(item: WorkItem, worktree: string, gates: Gate[], options: GateOptions = {}) {
  for (const [i, g] of gates.entries()) { /* spawn, collect output, push result */ }
  await appendLedger(item, worktree, options, run); // file write in the middle
  printSummary(item, run);                          // console write in the middle
  return run;
}
```

After. The types say what can happen. `runGates` coordinates. `toGateResult` decides and has no I/O. Starting processes and writing the ledger are passed in.

```ts
export type GateResult =
  | { gateName: string; status: "passed"; durationMs: number }
  | { gateName: string; status: "failed"; durationMs: number; outputTail: string[] }
  | { gateName: string; status: "didNotRun"; reason: string }; // GAT-5: counts as a failure

export type CommandOutcome =
  | { kind: "exited"; exitCode: number; output: string; durationMs: number }
  | { kind: "didNotRun"; reason: string }; // command missing, or time limit reached

interface GateRunRequest {
  workItem: WorkItem;
  worktree: string;
  gates: Gate[];
}

interface GateRunEdges {
  runCommand: (gate: Gate, worktree: string) => Promise<CommandOutcome>;
  appendToLedger: (workItem: WorkItem, results: GateResult[]) => Promise<void>;
}

export async function runGates(request: GateRunRequest, edges: GateRunEdges): Promise<GateResult[]> {
  const results: GateResult[] = [];
  for (const gate of request.gates) {
    const outcome = await edges.runCommand(gate, request.worktree);
    results.push(toGateResult(gate, outcome));
  }
  await edges.appendToLedger(request.workItem, results);
  return results;
}

function toGateResult(gate: Gate, outcome: CommandOutcome): GateResult {
  if (outcome.kind === "didNotRun") {
    return { gateName: gate.name, status: "didNotRun", reason: outcome.reason };
  }
  if (outcome.exitCode !== 0) {
    const outputTail = lastLines(outcome.output, 20);
    return { gateName: gate.name, status: "failed", durationMs: outcome.durationMs, outputTail };
  }
  return { gateName: gate.name, status: "passed", durationMs: outcome.durationMs };
}

export function mayOpenPullRequest(results: GateResult[]): boolean {
  // GAT-5, GAT-6: a gate that failed or did not run blocks the pull request.
  return results.every((result) => result.status === "passed");
}
```

`toGateResult` and `mayOpenPullRequest` are tested with plain values. `runCommand` and `appendToLedger` are the only code that touches the machine, and they live in their own modules.

## Checklist for the stranger pass

- Every name is a full word from the glossary. No one-letter names, no `cfg`, no `done` or `safe` as function names.
- Every function either lists steps or does one step. None does both.
- No function with more than three parameters.
- No `any`. Every `as` has a comment saying why it is safe, and none follows a partial check.
- No optional field that is only meaningful in one state. That state is a union member.
- No file, process, console or clock call outside a function that was passed in or lives at the edge.
- Every `catch` handles or rethrows with context.
- No interface or class with one implementation.

## Common mistakes seen without this skill

- `runGates` appended to the ledger and printed to the console in the middle of deciding the result.
- A gate that could not start was reported as `failed` with an optional `reason`, so "did not run" had no shape of its own.
- A ledger record had `verdict: string` instead of the verdict union, and `branch?` and `pullRequestUrl?` that are only set in some outcomes.
- `records.push(parsed as LedgerRecord)` after checking five of twelve fields.
- A `Ledger` interface and a `FileLedger` class added "for SQLite later".
- `catch { // already gone }` and `.on("error", () => {})` around process kills.
- Helper names `text`, `safe`, `clip`, `done` and loop names `g`, `r`, `q`, `p`, `t`.
- Four-parameter helpers such as `toLedgerRecord(workItem, results, allowed, now)`.
- Verdicts renamed to `actionable`, `needsClarification` and `declined`.
