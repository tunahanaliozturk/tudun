# 3. Planning and risk

## In short

The agent writes a short plan before it writes code, and tudun shows that plan to you. For risky work, nothing is built until a person says the plan is right.

## Why it exists

A wrong plan is cheap to correct when it is five lines of text and expensive when it is five hundred lines of code. Some work is also more dangerous than other work: a change to authentication deserves a closer look than a change to a help text.

## Who uses it and how

An issue asks for a new column on the orders table. Because it touches a migration, tudun classes it as high risk. The agent's plan appears as a comment on the issue: which files, which migration, how it will be tested. tudun waits. Emre reads the plan, replies `approve`, and the build starts.

## Requirements

### Planning

- **PLN-1** For every item that passed triage, the developer role must produce a plan before changing any file.
- **PLN-2** A plan must state: what will change, which parts of the code it touches, how the change will be checked, and anything the agent is unsure of.
- **PLN-3** The plan must be written to the source item.
- **PLN-4** The setting `plan_approval` must accept `always`, `risky` and `never`. With `always`, every plan waits for a person. With `risky`, only high-risk items wait. With `never`, none do.
- **PLN-5** While a plan waits, tudun must not build that item, and must go on with other items.
- **PLN-6** A person approves or refuses a plan by replying on the source item. A refusal with a reason must send the item back to planning with that reason.
- **PLN-7** The approved plan must be included in the pull request.

### Risk

- **PLN-8** Every item must be given a risk class, *normal* or *high*, before planning ends.
- **PLN-9** The risk class must come from rules in the configuration: path patterns (for example authentication, payments, migrations, CI definitions) and labels.
- **PLN-10** If the plan names files that match a high-risk pattern, the item must become high risk even if triage classed it as normal.
- **PLN-11** A high-risk item must always have its plan approved by a person when `plan_approval` is `risky` or `always`.
- **PLN-12** If the finished change touches a high-risk path that the plan did not mention, tudun must say so in the pull request.

## How we know it works

- *Given* `plan_approval: risky` and a normal item, *when* the plan is written, *then* the build starts without waiting.
- *Given* `plan_approval: risky` and an item whose plan names a migration file, *when* the plan is written, *then* the item waits and other items continue.
- *Given* a waiting plan, *when* a person refuses it with a reason, *then* a new plan is written that addresses the reason.
- *Given* a build that changed a high-risk path absent from the plan, *when* the pull request is opened, *then* its description points this out.

## Built so far

M2 builds PLN-8 and PLN-9 for the item's own text: `tudun triage` classes an item as high risk when it carries a label listed in `risk.high_labels` or names a path that matches a pattern in `risk.high_paths`, and prints the rule that matched. Planning and the rest of the risk rules are built in M3.

## Out of scope

- Deciding who is allowed to approve a plan. tudun accepts a reply from anyone who can comment on the source item. Who can merge is decided by the host's own rules.

## Open questions

- The exact words that count as approval on each source, and how to avoid reading an unrelated comment as one.
