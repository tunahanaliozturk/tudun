# 0005: GitHub is reached through its own command-line tool

Status: accepted

## Context

The GitHub source has to list issues, and later comment on them and open pull requests. All of that needs the user's sign-in. tudun must never read, store or print a credential ([ALL-2](../requirements/README.md#requirements-that-apply-to-every-feature)), and [ADR 0002](0002-local-cli-driving-installed-tools.md) already made the same choice for agent tools.

## Decision

tudun talks to GitHub only by starting `gh`, the GitHub command-line tool the user has installed and signed in to, as a child process with an argument array. tudun contains no GitHub API client and never asks for a token.

## Why

- The sign-in stays inside GitHub's own tool. There is no token for tudun to leak.
- It works with whatever the user already set up: a browser sign-in, an enterprise host, a token in the environment.
- It is the same pattern as the runners, so there is one way of starting an outside tool, one place where the child's environment is cut down to an allow-list (S-6), and one thing to test.

## Rejected

- **Calling the GitHub API with a token from the environment or the configuration.** It works without `gh`, but tudun would handle a credential on every request, and the configuration is not allowed to hold one (STD-10).
- **An API client library.** A large dependency that still needs a token.

## Cost

`gh` has to be installed and signed in; `tudun run` reports the source as unreachable when it is not. tudun depends on the shape of `gh`'s JSON output, and checks it on every read. One process is started per repository per run, which is slower than a kept-open connection. A repository with 200 or more marked open issues is reported and not read, because one call cannot tell "200" from "more than 200".
