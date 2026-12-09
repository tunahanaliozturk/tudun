# 0007: What triage asked is remembered in a local file, keyed by what a person wrote

Status: accepted

## Context

tudun must not ask the same question twice, and must look again once the item changes ([TRI-7](../requirements/02-triage.md)). So it has to know, on the next run, whether an item is the one it already spoke about. Its own comment and label are on the item too, and must not count as a change.

## Decision

After a verdict is written to a source, tudun stores the item's *revision* and the verdict in `.tudun/state/triage.json` in the target repository. The revision is a SHA-256 digest of the title, the body, the labels and the comments, with everything tudun wrote itself left out by the source: its quote block in an Obsidian note, its `tudun:` labels and its marked comments on a GitHub issue. On the next run an item whose revision equals the stored one is left alone. An item whose revision changed is checked again; when the verdict and the parts asked for come out the same as what was stored, tudun stores the new revision and writes nothing, because a second copy of the same questions helps nobody. The directory ignores itself in git, and the file is written whole through a temporary file.

## Why

- A new label or a bystander's comment changes the revision without answering anything. Comparing what would be said with what was said keeps the item quiet.
- One rule for every source: "did a person change anything". A source only has to leave tudun's own writing out when it reads.
- No extra call to the source to find out what was asked.
- The verdict is stored only after the write succeeded, so a failed write is tried again on the next run.

## Rejected

- **Read the answer from the source: the label or the last comment says it was asked.** It cannot tell "asked and unchanged" from "asked, then edited", because a GitHub issue list does not say when the body changed relative to a comment, and an Obsidian note has no times at all.
- **Put the digest inside tudun's comment.** It works without a local file, but it makes the comment noisier for the reader, and an edit by anyone who can comment could forge it.
- **The ledger.** It will record verdicts (TRI-9) but it is append-only history built in M5, not a lookup table.

## Cost

The memory belongs to one checkout. A second checkout of the same repository, or a deleted `.tudun/state`, asks open questions once more. Entries for items that are closed or deleted stay in the file; it grows by about 150 bytes per item ever triaged. If the write to the source succeeds and the process dies before the memory is saved, the question is repeated once.
