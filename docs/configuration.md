# Configuration

tudun reads one file, `.tudun/config.yml`, in the root of the target repository. `tudun init` writes a starting version. Every setting is optional and has the default shown here; the defaults are the cautious choice.

The file is checked before any command does anything. An unknown key, a wrong type or a missing value stops the command with the key and its line:

```
.tudun/config.yml: line 12: Unknown key "ouput". Did you mean "output"?
```

**Secrets never go in this file.** A value that looks like a key or a token stops the command. tudun does not need any: it starts tools that are already signed in.

## Example

```yaml
sources:
  obsidian:
    vault: ../notes
    tag: tudun
  github:
    repositories: [acme/shop]
    label: tudun
default_repository: acme/shop
roles:
  triage: { runner: claude, model: haiku }
  developer: { runner: claude, model: sonnet }
  reviewer: { runner: codex }
output: pr
plan_approval: risky
```

## Settings

| Setting | Meaning | Default |
|---------|---------|---------|
| `sources.obsidian.vault` | Path to the vault directory. A relative path starts at the repository root. Required when `obsidian` is present. | none: the source is off |
| `sources.obsidian.tag` | The tag that marks a task for tudun. `tudun` and `#tudun` mean the same. | `tudun` |
| `sources.github.repositories` | The repositories whose issues are read, each as `owner/name`. Required when `github` is present. | none: the source is off |
| `sources.github.label` | The label that marks an issue for tudun. | `tudun` |
| `default_repository` | Where the work lands for a work item that names no target repository. | none: such an item is reported as incomplete |
| `roles.<role>.runner` | The agent tool for `triage`, `developer` or `reviewer`: `claude`, `codex` or `copilot`. Read and checked today, used from M3. | none |
| `roles.<role>.model` | The model that tool is asked to use. | the tool's own default |
| `output` | `pr` opens a pull request; `notify` only tells you the work is ready. Used from M4. | `pr` |
| `plan_approval` | When a plan waits for a person: `always`, `risky` or `never`. Used from M3. | `always` |
| `risk.high_paths` | Glob patterns. A work item that names a matching path is high risk. Giving the list replaces the default. | `**/auth/**`, `**/payments/**`, `**/migrations/**`, `.github/**` |
| `risk.high_labels` | Labels that make a work item high risk, compared without regard to case. | none |
| `standards.index` | The index agents read first. | `AGENTS.md` |
| `standards.architecture` | Structure and boundaries. | `docs/architecture.md` |
| `standards.decisions` | The directory of decision records. | `docs/adr` |
| `standards.code` | The code standard. | `docs/standards/code.md` |
| `standards.security` | The security standard. | `docs/standards/security.md` |
| `standards.quality` | The quality standard. | `docs/standards/quality.md` |

A standards path is relative to the repository root and may not leave it.

With no source configured, tudun reads nothing. It never takes work from a place you did not name.

## Marking work for tudun

**Obsidian.** An open checkbox task carrying the tag:

```markdown
- [ ] #tudun Fix the login redirect [repository:: acme/shop]
    After signing in, the user lands on the home page, not the page they asked for.
    Acceptance: a test signs in from /orders and ends on /orders.
```

The indented lines beneath the task are its body. A task with no indented lines and a link, such as `- [ ] #tudun [[Login redirect]]`, takes its body from that note. `[repository:: owner/name]` names the target repository; without it, `default_repository` is used. Checked tasks are finished work and are not read.

**GitHub.** An open issue carrying the label. The work lands in the repository the issue is in.

## What a work item must say

`tudun triage` checks each item against `.tudun/ticket-template.md`, which `tudun init` writes and you may edit. Every `## ` heading in that file is a part the item must have. A part counts as present when the item has a heading with that name, or a line starting `Name:`, with something beneath or beside it:

```markdown
- [ ] #tudun Fix the login redirect
    Goal: land on the page the user asked for after signing in.
    Acceptance criteria: signing in from /orders ends on /orders.
    Scope: the redirect only, not the sign-in form.
    Affected area: the session part of the web app.
```

For a missing part tudun writes a question at the item, with the template's text for that part and its `Example:` line. It asks once and looks again when the item's text changes. What it asked is remembered in `.tudun/state/`, which is local to your checkout and ignores itself in git.
