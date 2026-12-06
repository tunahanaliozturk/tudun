# 4. Runners and roles

## In short

You choose which agent tool does which job. The model that reviews the code can be a different one from the model that wrote it. tudun starts the tools you already have and never sees how they sign in.

## Why it exists

People pay for different tools, and no one model is best at everything. A reviewer that shares the author's blind spots finds less. Letting each job have its own tool makes the review worth more and lets people use what they already have.

## Who uses it and how

Selin has a Claude subscription and a Codex subscription, both signed in on her laptop. Her configuration says:

```yaml
roles:
  triage:    { runner: claude, model: haiku }
  developer: { runner: claude, model: sonnet }
  reviewer:  { runner: codex }
```

tudun starts the `claude` tool to triage and build, and the `codex` tool to review. It never asks her for a key.

## Requirements

- **RUN-1** There must be three roles: triage, developer and reviewer.
- **RUN-2** Each role must be mapped to a runner in the configuration, with an optional model name.
- **RUN-3** A runner must take a task, a working directory and a set of rules, and return a result that says whether it finished, what it produced, and how long it took.
- **RUN-4** A runner must start the agent tool installed on the user's machine as a separate process. tudun must not call a model provider's API itself in this mode.
- **RUN-5** The first release must include runners for Claude Code, Codex and GitHub Copilot.
- **RUN-6** tudun must not read, copy or store the sign-in data of any agent tool.
- **RUN-7** A runner may also be configured with an API key taken from an environment variable. The key must never be written to the configuration file, the ledger or the logs.
- **RUN-8** Before a run starts, tudun must check that every configured tool is installed and reports a version, and must stop with a clear message if one is not.
- **RUN-9** If the developer and reviewer roles use the same runner and model, tudun should warn that the review is less independent. It must still run.
- **RUN-10** A runner must pass the standards files and the relevant skills to the tool in the way that tool expects.
- **RUN-11** A runner must be stoppable from outside. When a budget runs out, the tool's process must be ended, not left running.
- **RUN-12** Where a tool reports token use or cost, the runner must return it. Where it does not, the runner must return "unknown", not zero.
- **RUN-13** Adding a runner must not require a change outside that runner's own code and the list of known runners.

## How we know it works

- *Given* a configuration naming a tool that is not installed, *when* tudun starts, *then* it stops before doing any work and names the missing tool.
- *Given* the same item, *when* it is built once with each of the three runners, *then* each produces a change in its own worktree without a change to tudun's core.
- *Given* a runner started with a time budget of one minute on a task that takes longer, *when* the minute passes, *then* the tool's process is gone and the result says "stopped: over budget".
- *Given* an API key in an environment variable, *when* a run finishes, *then* the key's value appears in no file tudun wrote.

## Out of scope

- Choosing a model automatically, or falling back to another provider when one fails.
- Caching or batching model calls.

## Open questions

- Each tool has its own way of limiting what the agent may do. The common subset that all three runners can enforce is not yet known, and it decides how much of [Safety](09-safety.md) can be guaranteed from outside.
- Whether a provider permits its subscription to be used through a tool like tudun is for the user to check. The documentation must say so plainly, and must not promise it.
