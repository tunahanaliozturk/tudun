# 0001: TypeScript

Status: accepted

## Context

Most of tudun is glue: reading tickets from several services, starting agent tools as child processes, talking to a git host. The language has to make that glue short and has to be something a contributor is likely to have installed already.

## Decision

TypeScript on Node.js, with strict compiler settings.

## Why

Every planned source has an official client in this ecosystem: GitHub, Azure DevOps, Notion and Slack. The agent tools tudun drives are commonly installed through the same package manager, so the people who would use tudun usually have Node.js already.

## Rejected

- **Go.** A single binary is the easier install. It was rejected because the service clients would have to be written or taken from less maintained packages, and that is most of the work.
- **Python.** Equal on agent tooling, weaker on the host clients and looser on types for a tool whose job is to enforce rules.
- **C#.** No advantage for this kind of glue, and a heavier runtime to ask of users.

## Cost

Users need Node.js. Start-up is slower than a native binary, which matters little for a tool whose runs take minutes.
