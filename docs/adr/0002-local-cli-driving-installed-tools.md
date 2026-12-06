# 0002: A local command-line tool that drives installed agent tools

Status: accepted

## Context

Users want to choose the model per role and to use what they already pay for, whether that is a subscription or an API key. tudun must not become a place where other people's credentials are kept.

## Decision

tudun runs on the user's machine as a command-line tool. It does not call model APIs itself. It starts the agent tool the user has installed and signed in to, as a child process, behind one runner interface. State is kept in files under `.tudun/`.

## Why

The user's sign-in stays inside the provider's own tool, so tudun never sees a token. Adding a provider is one runner. With no server and no account, trying tudun on one repository costs one command.

## Rejected

- **A daemon with a database and webhooks.** Faster to react, but it needs a public address or a tunnel and a service to look after.
- **A GitHub App or CI-native tool.** Tied to one host, and it cannot use a sign-in that lives on the user's machine.

Both are described in [the design](../design.md#approaches).

## Cost

Sources are polled, so tudun reacts in minutes and not seconds. One machine limits how many items run at once. Each provider tool has its own flags and permission model, and the runner layer has to absorb the differences.
