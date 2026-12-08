# Code standard

The aim is code that a newcomer can read top to bottom and understand without asking anyone. When a rule here and readability disagree, readability wins and the rule gets fixed.

Rules a tool can check are checked by the tool (compiler, linter, formatter) and are not repeated here. This file is for what needs judgment.

## Names

- **C-1** A name says what the thing is or does, in the words of the [requirements glossary](../requirements/README.md#words-used-in-these-files). A work item is a `workItem`, never a `ticket`, `task` or `job` in one place and something else in another.
- **C-2** No abbreviations beyond the ones everyone knows (`id`, `url`, `api`). `configuration` or `config` is fine; `cfg` is not.
- **C-3** Functions are verbs (`readWorkItems`), values are nouns (`workItems`), booleans read as a statement (`isReady`, `hasGates`).
- **C-4** A name that needs a comment to explain it is the wrong name.
- **C-4a** Files are named in kebab-case after the one thing they hold: `run-gates.ts`, `work-item.ts`.

## Functions

- **C-5** A function does one thing, and its name says which.
- **C-6** A function is read at one level of detail. It either coordinates steps or does a step, not both.
- **C-7** Return early for the unusual case and keep the main path unindented.
- **C-8** More than three parameters become one named object.
- **C-9** No boolean parameters that switch behaviour. Write two functions, or pass a named option.
- **C-10** A function that can fail says so in its return type or its documentation. It never returns a half-filled result.

## Types

- **C-11** No `any`. Data from outside (files, command output, network) enters as `unknown` and is checked once, at the edge, into a typed value.
- **C-12** Make wrong states impossible to write. A verdict is a union of `ready`, `needsInformation` and `outOfScope`, each with only the fields it has; it is not one object with optional fields.
- **C-13** No type assertions (`as`) to silence the compiler. If one is unavoidable, a comment says why it is safe. Narrowing a value to a record after checking that it is a non-null object is the one routine case, and it lives in a single shared helper.
- **C-14** Export the smallest surface that works. What is not exported can be changed freely.

## Structure

- **C-15** One module, one reason to change. A source knows its tracker; a runner knows its tool; the core knows neither.
- **C-16** Dependencies point inward. The core defines the interfaces; sources, runners and the host adapters implement them. The core never imports an adapter.
- **C-17** Side effects (file system, processes, network, clock) live at the edges and are passed in. Logic in the middle takes values and returns values, so it can be tested without mocks.
- **C-18** No abstraction until there are two real uses. An interface with one implementation and no second one planned in the roadmap is removed. A function or small object passed in so that a side effect can be replaced in a test (C-17) is not an abstraction in this sense and is expected.
- **C-19** No new dependency for something a few lines can do. A new dependency is named in the pull request with its licence and the reason.

## Errors

- **C-20** An error message says what went wrong, where, and what the reader can do. `Cannot read .tudun/config.yml: line 12, unknown key "ouput". Did you mean "output"?`
- **C-21** Never swallow an error. Handle it, or let it rise with context added.
- **C-22** A step that was skipped or could not run is reported as that. It is never reported as a success. (See ALL-3.)
- **C-23** Expected outcomes (a work item is not ready, a gate failed) are values. Malformed data from outside (model output, a line in the ledger, a configuration file) is also an expected outcome and is returned as a value. Exceptions are for what should not happen: a broken assumption in tudun's own code.

## Comments

- **C-24** Code says what; a comment says why. Comment a decision, a constraint or a trap, never a restatement of the line beneath it.
- **C-25** A requirement the code implements is named where it helps: `// OUT-6: there is deliberately no merge call here.`
- **C-26** No commented-out code, no `TODO` without an issue number.

## Things that are never allowed

- **C-27** No call that merges a pull request or enables auto-merge, anywhere, including tests. ([ADR 0003](../adr/0003-never-merge.md))
- **C-28** No reading of an agent tool's or git host tool's sign-in data.
- **C-29** No secret in a log line, an error message, a test fixture or the ledger.

## Before you call it done

Read your change once as a stranger. If you had to stop and work something out, the next reader will too: rename it, split it, or explain why.
