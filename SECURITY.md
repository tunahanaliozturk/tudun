# Security policy

## Reporting a vulnerability

Report it privately through GitHub: the **Security** tab of this repository, then **Report a vulnerability**. Please do not open a public issue, discussion or pull request for it.

Include what you found and how to reproduce it. You will get an answer within 7 days, and a fix or a plan within 30 days for confirmed issues. You are credited in the advisory unless you ask not to be.

## Supported versions

Security fixes go into the latest release only. Nothing is released yet.

## What counts

tudun starts coding agents on your machine and gives them work that came from text other people can write. Once there is code, these count as vulnerabilities:

- Any path by which tudun merges a pull request.
- Ticket or comment text that changes what tudun or an agent is permitted to do.
- A token, key or password that tudun reads, stores, logs or writes to the ledger.
- An agent run that changes a protected path (standards, CI definitions, `.tudun/`) without being stopped.
- A gate reported as passed when it failed or did not run.
- A work item in one repository that makes tudun write to another.

## What does not count

The limits written down in [docs/design.md](docs/design.md), including the one about push permission under "Constraints", are known and are not vulnerabilities. Flaws in the agent tools tudun starts belong to their vendors, unless tudun's way of starting them is what makes the flaw reachable.
