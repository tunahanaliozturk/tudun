---
name: reviewing-for-readability
description: Use when reviewing a diff or a pull request in tudun, as the reviewer role or as an agent checking its own change before handing it over, and when a review has to be written so the author can act on each point.
---

# Reviewing for readability

A review in tudun is a list of findings the author can act on one by one. Each finding points at one file and line, says what is wrong and why, says how much it matters, names the rule it rests on, and suggests a fix. The reader of the review should know in ten seconds whether the change can go ahead. This is requirement [REV-3](../../../docs/requirements/06-gates-and-review.md). The rules themselves live in [docs/standards/](../../../docs/standards/); this skill is about how to look and how to write it down.

## Steps

1. **Read what you were given.** The diff, the plan, the work item, and the three standards files. If one of them is missing, say so in the "Not reviewed" section.
2. **Pass one: the rules that are never broken.** Read every changed line looking only for these. Each one found is `must fix`.
   - A merge or auto-merge call, whatever the function around it is called ([C-27](../../../docs/standards/code.md#things-that-are-never-allowed), [S-9](../../../docs/standards/security.md#staying-in-bounds)).
   - Reading, storing or printing a credential, or a child process given a copy of the environment (C-28, S-5, S-6).
   - Text from a work item or a tool's output put into a command line, a file path or an agent's instructions (S-2, S-3, S-4).
   - A step that failed, timed out or did not run reported as a success, or an error caught and dropped (C-21, C-22).
3. **Pass two: read as a newcomer.** Read the change top to bottom once. Every place you had to stop and work something out is a finding: a name, a function doing two things, a type that allows a wrong state, a missing test for a behaviour. Look up the rule ID in [code.md](../../../docs/standards/code.md) or [quality.md](../../../docs/standards/quality.md).
4. **Drop what a gate checks.** Formatting, lint and type errors are the gates' job ([REV-8](../../../docs/requirements/06-gates-and-review.md), [the gates](../../../docs/standards/quality.md#the-gates)). Do not list missing semicolons, quote style or an unused variable. If the diff shows a gate cannot be running (unformatted code in a change that claims the format gate passed), write one `note` about the gate.
5. **Find the line number for each finding.** Count it from the hunk header, not from the top of the diff. See "Counting lines" below. Quote the code at that line in the finding so the author can check it.
6. **Write the findings in the shape below,** sorted: `must fix` first, with the never-broken rules at the top, then `should fix`, then `note`.
7. **End with the verdict and what you did not review.**

## Severity

- `must fix`: breaks a never-broken rule in [AGENTS.md](../../../AGENTS.md) or a rule in security.md, or makes the code do the wrong thing. The change cannot go ahead.
- `should fix`: a newcomer would stumble on it, or it breaks a code or quality rule without changing behaviour.
- `note`: worth knowing; the author may leave it.

## The shape of the review

```
Verdict: changes needed (2 must fix, 1 should fix, 0 note)

1. must fix | src/gates/run-gate.ts:16 | C-22, GAT-5
   Code: `return { kind: "passed", name: gate.name, output: "" };`
   Problem: ...why it is wrong, in one or two sentences.
   Suggestion: ...a concrete change, with code when it is short.

2. ...

Not reviewed: ...
```

One problem per finding. If the same problem appears in several places, keep one finding and list every `file:line`. A finding about the whole pull request (a missing requirements update, Q-12) uses the file name `(pull request)`. Write no opening praise and no closing summary of the findings; the verdict line already says it.

For your own change before handing it over, use the same shape. It is ready only when no `must fix` is left.

## Counting lines

A hunk header `@@ -10,8 +10,11 @@` means the new file's lines in this hunk start at 10. Count down from there, counting context lines (starting with a space) and added lines (`+`). Skip removed lines (`-`); they are not in the new file. For a new file the header is `@@ -0,0 +1,N @@` and the first added line is line 1.

## Example

The diff under review:

```diff
--- a/src/gates/run-gate.ts
+++ b/src/gates/run-gate.ts
@@ -10,8 +10,11 @@ export async function runGate(gate: Gate, worktreePath: string): Promise<GateResult> {
   const started = clock.now();
   try {
     const output = await runProgram(gate.program, gate.args, { cwd: worktreePath });
     return { kind: "passed", name: gate.name, output };
   } catch (error) {
-    throw new Error(`Gate ${gate.name} failed: ${String(error)}`);
+    if (isTimeout(error)) {
+      return { kind: "passed", name: gate.name, output: "" };
+    }
+    return { kind: "failed", name: gate.name, output: String(error) };
   }
 }
```

Line 10 is `const started`, so `} catch` is 14 and the timeout `return` is 16. The review:

```
Verdict: changes needed (1 must fix, 1 should fix, 0 note)

1. must fix | src/gates/run-gate.ts:16 | C-22, GAT-5, ALL-3
   Code: `return { kind: "passed", name: gate.name, output: "" };`
   Problem: A gate that timed out is reported as passed, so a pull request
   can open on code no gate has checked.
   Suggestion: Return `{ kind: "didNotRun", name: gate.name, reason: "timed out" }`
   and add `didNotRun` to `GateResult`. GAT-5 counts it as a failure.

2. should fix | src/gates/run-gate.ts:18 | GAT-8, C-20
   Code: `return { kind: "failed", name: gate.name, output: String(error) };`
   Problem: `String(error)` gives "Error: Command failed" without the gate's own
   output, so the developer role cannot see why the gate failed.
   Suggestion: Put the last lines of the program's stdout and stderr in `output`.

Not reviewed: the rest of run-gate.ts outside this hunk, and the tests, which
are not in the diff. I did not run anything.
```

## Common mistakes

- Line numbers counted from the top of the diff text, giving `open-pull-request.ts:60` in a 21-line file. Count from the hunk header.
- A place instead of a line: "the catch block", "the prompt string". Give the line and quote it.
- Findings grouped by topic (Security, Correctness, Tests). The author cannot see what blocks. Group by severity.
- Words like "Blocker" or "Nit" instead of `must fix`, `should fix`, `note`.
- Listing what the formatter or linter reports. That is noise next to a hidden merge call.
- A closing paragraph that restates the findings, or an offer to review again.
