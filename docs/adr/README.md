# Decision records

A decision record is a short note written when a choice is made that would be expensive to change later. It says what was chosen, why, what was turned down, and what the choice costs. Read them when you wonder "why is it built this way?", and before you propose changing one of these choices.

| # | Decision | Status |
|---|----------|--------|
| [0001](0001-typescript.md) | tudun is written in TypeScript | accepted |
| [0002](0002-local-cli-driving-installed-tools.md) | A local command-line tool that drives installed agent tools | accepted |
| [0003](0003-never-merge.md) | tudun never merges | accepted |
| [0004](0004-node-runs-the-typescript.md) | Node runs the TypeScript, tests included | accepted |
| [0005](0005-github-through-its-own-command-line-tool.md) | GitHub is reached through its own command-line tool | accepted |
| [0006](0006-triage-checks-structure-before-any-model.md) | Triage checks structure without a model, and the model's judgement arrives with the runners | accepted |
| [0007](0007-triage-memory-is-a-local-file.md) | What triage asked is remembered in a local file, keyed by what a person wrote | accepted |

## Writing one

Copy [the template](template.md) to the next number. Keep it to one page. A good record can be understood by someone who was not in the conversation.

- **One decision per record.**
- **Name what you rejected.** A record with no rejected option is a description, not a decision.
- **State the cost.** Every choice has one. If you cannot name it, you have not finished thinking.
- **Do not edit an accepted record to change its decision.** Write a new one that replaces it, and mark the old one *superseded by NNNN*.
- **A record is replaced whole.** If only part of a decision changes, the new record restates the part that stays, so that a reader needs only the newest record. There is no "partly superseded" status.

## Status values

- *proposed*: under discussion.
- *accepted*: in force.
- *superseded by NNNN*: replaced, kept for history.
