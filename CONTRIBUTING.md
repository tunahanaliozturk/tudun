# Contributing

Thanks for looking. tudun is at the design stage: there is no code yet, so the most useful contributions right now are about the design.

## What helps most today

- Read [docs/design.md](docs/design.md) and open an issue where it is wrong, unclear or missing a case you have met.
- Tell us how you keep tickets and which agent tool you use. Sources and runners are prioritised from that.
- Pick up one of the open questions at the end of the design document.

## Proposing a change

Open an issue first for anything larger than a typo. Say what problem you have, not only what you want changed. A change to a decision recorded in [docs/adr/](docs/adr/) needs a new decision record that replaces the old one and names what was rejected.

## Pull requests

- One concern per pull request.
- Say what you changed, why, and how you checked it.
- Documentation is written in plain English, in full sentences, without marketing.
- Every claim about behaviour or performance names the test or the measurement behind it.

## Code standards (from M1 on)

These apply once there is code:

- TypeScript with strict settings. Compiler and lint warnings fail the build.
- A change in behaviour comes with a test that fails without it.
- No new dependency for something a few lines can do. A new dependency is named in the pull request with its licence.
- Nothing in the code may merge a pull request, read a credential store or log a secret. See [ADR 0003](docs/adr/0003-never-merge.md).

## Documents are part of the work

- A change in behaviour updates the matching file in [docs/requirements/](docs/requirements/README.md) in the same pull request, and names the requirement IDs it touches.
- A choice that would be expensive to change later gets a record in [docs/adr/](docs/adr/README.md).
- Write for a reader who was not in the conversation. Short sentences, a concrete example, and no term used before it is explained.

## Commits

Short imperative subject, a body when the reason is not obvious. Sign-off is not required.

## Conduct

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Licence

By contributing you agree that your contribution is licensed under [Apache-2.0](LICENSE).
