# 8. Standards and setup

## In short

The rules an agent has to follow (architecture, code style, security, quality) are files in your repository. People and agents read the same files. One command sets them up, and one command checks that everything is in place.

## Why it exists

Agents write code that matches whatever they were told, and when they were told nothing they write generic code. Rules kept in someone's head or in a wiki do not reach them. Rules kept in the repository are versioned with the code, reviewed like code, and available to every tool.

## Who uses it and how

Burak runs `tudun init` in his repository. It creates the files below and fills each with headings and short prompts, not invented rules. He writes his team's real conventions into them over an afternoon. Then `tudun doctor` tells him that two of his three agent tools are installed, that his main branch does not require a review, and that he has no gates configured.

## Requirements

### Where things live

- **STD-1** The standards must live in the target repository, in these places:

  ```
  AGENTS.md                  index: what is where
  docs/architecture.md       structure and boundaries
  docs/adr/                  decisions and their reasons
  docs/standards/code.md
  docs/standards/security.md
  docs/standards/quality.md
  .tudun/config.yml          roles, output, gates, budgets, risk rules
  .tudun/ticket-template.md  what a good work item contains
  .tudun/skills/             task-specific instructions for the agents
  ```

- **STD-2** The paths in STD-1 must be changeable in the configuration, for repositories that already keep these documents elsewhere.
- **STD-3** tudun must give the standards to every role that needs them: the developer and the reviewer always, triage for the ticket template.
- **STD-4** A skill is a Markdown file describing how to do one kind of task in this repository. tudun must give an agent the skills that match the item, and should not give it all of them.

### `tudun init`

- **STD-5** `tudun init` must create any of the files in STD-1 that are missing, and must never overwrite a file that exists.
- **STD-6** The files it creates must contain structure and questions to answer. They must not contain made-up rules presented as the team's own.
- **STD-7** `tudun init` must print what it created and what it left alone.

### Configuration

- **STD-8** The configuration must be checked when tudun starts. An unknown key, a wrong type or a missing required value must stop the run with a message naming the key and the line.
- **STD-9** Every setting must have a documented default, and the defaults must be the safe choice. The settings and their defaults are listed in [configuration.md](../configuration.md).
- **STD-10** The configuration must not be able to hold a secret. A value that looks like a key must be rejected with advice to use an environment variable.

### `tudun doctor`

- **STD-11** `tudun doctor` must check and report, one line each: the standards files, the configuration, each configured agent tool and its version, access to each source, access to the git host, branch protection, and the gates.
- **STD-12** Each line must be *ok*, *problem* or *could not check*, with what to do about it.
- **STD-13** `tudun doctor` must change nothing.

## How we know it works

- *Given* a repository with an existing `AGENTS.md`, *when* `tudun init` runs, *then* that file is byte-for-byte unchanged and the output says it was left alone.
- *Given* a configuration with a misspelled key, *when* any command runs, *then* it stops and names the key and its line.
- *Given* a configuration containing a string shaped like an API key, *when* any command runs, *then* it stops and points to environment variables.
- *Given* a machine without one of the configured tools, *when* `tudun doctor` runs, *then* that tool's line reads *problem* and the others are still checked.

## Built so far

M1 builds STD-1, STD-2 and STD-5 to STD-10. `tudun init --dry-run` shows what would be created and writes nothing (ALL-4). STD-3 and STD-4 are built with the runners in M3, and `tudun doctor` (STD-11 to STD-13) in M4.

## Out of scope

- Writing the team's standards for them.
- Enforcing a standard by reading it. Anything that can be enforced by a tool belongs in a gate.

## Open questions

- Whether `tudun init` should offer starter content per language as an explicit, clearly labelled option.
- How skills are matched to items: by label, by path, or by the triage role.
