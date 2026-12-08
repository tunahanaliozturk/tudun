---
name: keeping-docs-with-code
description: Use when a change alters what tudun does, adds or removes a feature, option or verdict, settles an open question, or makes a choice that would be expensive to reverse, such as a file location, a runtime, a dependency or a data format. Also use when asked to "record", "write down" or "document" a decision.
---

# Keeping documents with the code

## Overview

tudun's documents are part of the change, not a follow-up. Three places can need an edit: the feature file in [docs/requirements/](../../../docs/requirements/README.md), a decision record in [docs/adr/](../../../docs/adr/README.md), and [CHANGELOG.md](../../../CHANGELOG.md). Each is read by someone who was not in the conversation: a user, a new contributor, a reviewer a year from now. Write so that reader understands it without asking you. The rules are [Q-12, Q-13 and Q-14](../../../docs/standards/quality.md#documents).

## Steps, in order

1. **Search before you add.** Grep every file in `docs/requirements/` and `docs/design.md` for the behaviour, not only the file you expect. If a requirement already says it, change that one. If two would disagree, stop and report the conflict instead of adding a second rule. A request that says "we forgot that" may be wrong; check.
2. **Update the requirement.**
   - A new requirement takes the next free ID of its prefix. Look at the highest ID in the file, including removed ones.
   - A removed requirement keeps its ID and line, and becomes `- **TRI-5** *Removed.* <why, in one sentence>.` Never reuse that ID.
   - A changed requirement keeps its ID. If its meaning changes, say why in the changelog line.
   - Use *must*, *should* or *may* with the meanings in the requirements README.
3. **Add a *given / when / then* example** under "How we know it works" for every new or changed requirement. It names a concrete input and an observable result. This is the line a test will be written from.
4. **Move settled open questions.** If the change answers an item under "Open questions" in the feature file or `design.md`, delete it there and state the answer as a requirement.
5. **Decide whether it needs a decision record.** It does if undoing the choice later would mean migrating users' data, changing what they must install, or rewriting more than one part of tudun. If so:
   - Copy [the template](../../../docs/adr/template.md) to the next number and add it to the index.
   - Context says what forced the choice, in facts. Not who decided or where.
   - Status is *proposed* while any part of the decision is still open. *Accepted* means nothing in it is undecided.
   - Changing an accepted record's decision means a new record and *superseded by NNNN* on the old one.
6. **Write the changelog line** under `## Unreleased`, in Added, Changed or Removed. Write what the user can now do or must now do, and why it matters to them. Requirement IDs, file names and function names do not go in it.
7. **Read it as a stranger.** Every term is either in the [glossary](../../../docs/requirements/README.md#words-used-in-these-files) or explained in the sentence where it first appears. Every reference to another rule names what it says, not only its ID. Short sentences.

## Example

A change makes tudun print each gate's result as soon as that gate finishes.

Before. Added at the end of `06-gates-and-review.md`, with nothing else touched:

```markdown
Gate output is now streamed as discussed, see GAT-5/GAT-8.
```

After. In `06-gates-and-review.md`, under "Requirements", the next free ID:

```markdown
- **GAT-11** tudun must print each gate's name and result as soon as that gate
  finishes, not only when all gates are done.
```

Under "How we know it works":

```markdown
- *Given* three gates where the second takes ten minutes, *when* the gates run,
  *then* the first gate's result is on screen before the second one finishes.
```

In `CHANGELOG.md`, under `## Unreleased`, `### Changed`:

```markdown
- `tudun run` now shows each gate's result as soon as it finishes, so a failing
  test suite is visible without waiting for the slower gates after it.
```

No decision record: printing earlier is easy to undo.

## Common mistakes

- **A new requirement with no example.** The ID is added, "How we know it works" is not touched. Every new or changed ID gets a *given / when / then* line.
- **A second rule for a behaviour that already has one.** A new triage check for "names a target repository" was added while TRI-3 and SRC-8 already covered it, and the new one ignored SRC-8's default repository. Step 1 prevents this.
- **A changelog line about documents or code.** "Triage requirement TRI-12 added" or "Decision record 0004: Bun" tells a user nothing. Say "tudun now needs Bun installed instead of Node.js".
- **No changelog line for a change users will see.** Where tudun writes its files, what it commits, and what it needs installed are all visible to users.
- **Insider history in a record.** "The maintainers settled it on a call" is not a reason. Write the facts that made the choice right.
- **Terms the reader has not met.** `jsonl`, "state change", or a bare "see SAF-5". Explain on first use: "`.jsonl`, a text file with one JSON record per line".
- **An accepted record with an open part.** If the record has a "not decided" section that changes what gets built, its status is *proposed*. Ask the question; do not accept around it.

## When you are done

Say in your summary which requirement IDs you added, changed or removed, which record you wrote, and what you could not settle.
