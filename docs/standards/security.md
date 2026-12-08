# Security standard

tudun starts programs that can run commands, and feeds them text written by strangers. These rules are for everyone who writes tudun's code. What the product must do is in [the safety requirements](../requirements/09-safety.md); this file is how to write code that keeps those promises.

## Text from outside is data

- **S-1** Anything that came from a work item, a comment, a file in a target repository or the output of a tool is untrusted. Its type says so until it has been checked.
- **S-2** Untrusted text never becomes part of a command line by string concatenation. A process whose arguments include untrusted text is started with an argument array, never through a shell.
- **S-2a** `.tudun/config.yml` is the one exception to S-1. It is a protected path that only a person may change, so its values are trusted as the repository owner's own. A gate command from it is the owner's command line and may be run through a shell, exactly as written, with nothing untrusted added to it.
- **S-3** Untrusted text never chooses a file path without the path being resolved and checked to lie inside the directory it is meant for.
- **S-4** Untrusted text handed to an agent is placed in a clearly separated block and labelled as data. tudun's own instructions are never built by mixing the two.

## Secrets

- **S-5** tudun never reads an agent tool's or a git host tool's sign-in data.
- **S-6** A child process gets an environment built from an allow-list, never a copy of tudun's own.
- **S-7** Everything written to a log, a pull request, a source item or the ledger passes through the redaction step first. There is one redaction function; nothing writes around it.
- **S-8** No real secret in a test. Fixtures use values that are obviously fake.

## Staying in bounds

- **S-9** There is no merge or auto-merge call in the code base. A gate searches for them. ([ADR 0003](../adr/0003-never-merge.md))
- **S-10** A push names its repository and branch explicitly, and the code checks both against the work item before pushing.
- **S-11** Protected paths are checked by tudun on the finished diff, not by asking the agent.

## Dependencies

- **S-12** Few dependencies, pinned by a lock file, each with a licence compatible with Apache-2.0.
- **S-13** A dependency that runs code at install time needs a stated reason.

## When unsure

Fail closed. If tudun cannot tell whether something is safe, it stops and says what it could not tell.
