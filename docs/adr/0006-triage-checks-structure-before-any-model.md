# 0006: Triage checks structure without a model, and the model's judgement arrives with the runners

Status: accepted

## Context

Triage has two halves ([TRI-3, TRI-4](../requirements/02-triage.md)). One can be answered by reading the text: is there a goal, an acceptance criterion, a scope, an affected area, a target repository. The other is a judgement: is what is written there enough to act on. The roadmap put both in M2. The judgement needs a model, and tudun reaches a model only by starting an agent tool ([ADR 0002](0002-local-cli-driving-installed-tools.md)). The code that starts one, checks that it is installed, stops it when its budget runs out and cuts its permissions down is M3.

## Decision

M2 builds the model-free half and everything around it: the verdict, the questions written to the source, the memory of what was asked, and the risk class. `tudun triage` ends in *ready* or *needs information* from structure alone. The model's judgement, the *out of scope* verdict and the agreement rate over a fixed set of tickets move to M3 and are built on the runner. The model can only make a verdict stricter: an item that fails the structure check is never sent to a model.

## Why

- The structure check catches the common thin ticket ("login is slow, fix it") for free, in milliseconds, with the same answer every time. It is worth having alone.
- A triage runner built now would be a second, weaker way of starting an agent tool, written before the rules for starting one exist (budget, permissions, environment). It would be thrown away in M3.
- Asking the cheap question first means a model is only paid for on tickets that already have the right shape (TRI-11).

## Rejected

- **Build a small Claude-only caller in M2.** It meets the roadmap's wording, but it starts an agent on untrusted text before the safety work of M3 ([SAF-1 to SAF-3](../requirements/09-safety.md)) exists.
- **Hold the whole of triage back until M3.** Write-back to the sources and the memory are the larger part of the work and do not depend on a model.

## Cost

Until M3, a ticket that has all four parts filled with empty words passes as *ready*. Nothing is built from it yet, because nothing builds yet. The roadmap's M2 line about the agreement rate is moved to M3, and the first release still depends on it.
