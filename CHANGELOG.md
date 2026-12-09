# Changelog

Notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

### Added

- `tudun triage` checks every marked work item against `.tudun/ticket-template.md` without a model and ends in *ready* or *needs information*. For a missing part it writes a question at the item, with an example of a good answer. `--dry-run` reports the same verdicts and writes nothing.
- tudun asks once. What it asked is remembered in `.tudun/state/`, and an item is looked at again only when a person changes its text, labels or comments. When that change leaves the questions the same, they are not repeated.
- Obsidian source writes a `> **tudun:**` quote block beneath the task and replaces it on the next update. GitHub source sets a `tudun:` state label and adds a comment, through `gh`.
- Risk class per work item, from `risk.high_paths` and `risk.high_labels` in the configuration. The rule that matched is printed.
- The ticket template has an `Example:` line per part, used in the questions.
- Triage passes nothing into a repository whose standards files are missing, and names them.
- Decision records 0006 (triage without a model first) and 0007 (triage memory is a local file).
- `tudun init` writes the standards skeleton into a repository: an index for agents, architecture, decision records, the code, security and quality standards, a ticket template and a starting configuration. The files hold headings and questions, not invented rules. A file that exists is never overwritten, and `--dry-run` shows what would be created.
- `tudun run --dry-run` lists the work items a run would pick up, the ones it would leave alone because they name no target repository, and the sources it could not read. It writes nothing.
- Obsidian source: open checkbox tasks carrying your tag, with the indented text or the linked note as the body.
- GitHub source: open issues carrying your label, read through the `gh` command-line tool. tudun holds no token.
- `.tudun/config.yml` is checked before every command. A misspelled key is reported with its line and the nearest known key, and a value that looks like a secret stops the command. Settings and defaults are in `docs/configuration.md`.
- Decision records 0004 (Node runs the TypeScript and the tests) and 0005 (GitHub through `gh`).
- A target repository that is not written `owner/name` is reported as incomplete, on a work item and in the configuration.
- tudun starts `gh` only from an absolute directory of the `PATH`, never from the repository it is working in.
- CI on Windows, macOS and Linux.

- Design document, roadmap and the first three decision records.
- Requirements for the nine features of the first release, with acceptance examples.
- Decision record index and template.
- Code, quality and security standards, with an ID per rule.
- Four agent skills in `.claude/skills/`: writing readable code, writing tests, reviewing a change, and keeping the documents with the code.
- README diagrams of the pipeline, triage, roles and approval, drawn by `node tools/render-diagrams.mjs`.
- Contribution guide, code of conduct, security policy, issue and pull request templates.
- Logo.
