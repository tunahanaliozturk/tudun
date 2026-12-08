# 7. Output, approval and the ledger

## In short

When the work has passed its checks, tudun opens a pull request that carries its own evidence, or tells you it is ready, depending on your setting. A person approves or refuses. tudun writes down who and why. tudun never merges.

## Why it exists

The point of the whole process is that a person can decide quickly and safely. That needs the evidence in one place. And when something goes wrong a month later, "who approved this, and what did they know?" should have an answer that does not depend on anyone's memory.

## Who uses it and how

Kerem gets a pull request from tudun. Its description links the issue, shows the plan he approved, lists four gates as passed with their durations, and shows one review finding that was fixed and one left open. He disagrees with the approach and requests changes: "this should reuse the existing retry helper". tudun reads that review, gives the reason to the developer role, and pushes one more round. Kerem approves and merges it himself. The ledger gains one line for the item, with both of his reviews in it.

## Requirements

### Output

- **OUT-1** The setting `output` must accept `pr` and `notify`. With `pr`, tudun pushes the branch and opens a pull request. With `notify`, it pushes the branch and tells the user it is ready, and opens nothing.
- **OUT-2** A pull request description must contain: a link to the source item, the approved plan, each gate with its result, the review findings with their outcome, the runners and models used for each role, and any high-risk paths touched.
- **OUT-3** A pull request opened by tudun must say that it was produced by tudun.
- **OUT-4** tudun must write a short summary and the pull request link back to the source item.
- **OUT-5** tudun must not approve its own pull request, and must not request or dismiss reviews.

### Never merging

- **OUT-6** tudun's code must contain no operation that merges a pull request, and no setting or flag that adds one.
- **OUT-7** tudun must not enable auto-merge on a pull request.
- **OUT-8** `tudun doctor` must check that the target branch requires at least one approving review from a person, and must report one of three results: *required*, *not required*, or *could not check*, with the reason. It must never report *required* when it could not check.
- **OUT-9** When branch protection is not required or could not be checked, every run must print a warning that the no-merge rule rests on the user's own discipline.

### Approval and refusal

- **OUT-10** tudun must read approvals and refusals from the host's own review records. It must not keep its own list of who may approve.
- **OUT-11** When a person requests changes, tudun must give their comments to the developer role for one more round, then run the gates and review again.
- **OUT-12** The number of rounds after a refusal must be a setting, with a default of one. When the rounds run out, tudun must stop and report.
- **OUT-13** A pull request closed without merging must be recorded as refused, with the closing comment as the reason where there is one.

### Ledger

- **LED-1** tudun must keep a ledger with one record per work item, in a file in `.tudun/`.
- **LED-2** A record must hold: the source and item, the triage verdict, the risk class, the runners and models per role, the branch, the pull request, each gate result, the number of rounds, the cost where known, each approval or refusal with the person's account name, the time and the reason.
- **LED-3** The ledger must be append-only. A change to an item's state is a new line, never an edit to an old one.
- **LED-4** The ledger must contain no secret and no content from the source item beyond its title and link.
- **LED-5** The ledger must be plain text that a person can read and a script can parse, one record per line.
- **LED-7** A record must say how the item ended, as one of: *stopped before a pull request* (with the step and the reason), *handed over* (with the branch and the pull request, awaiting a person), *approved* or *refused* (both with the branch, the pull request, the person and the time; a refusal also with the reason). A record must hold only the fields its ending has.
- **LED-6** `tudun report` should summarise the ledger as Markdown: approval rate, common refusal reasons, rounds and cost per item. (After the first release.)

## How we know it works

- *Given* `output: notify`, *when* an item finishes, *then* the branch is pushed, no pull request exists, and the source item carries the notice.
- *Given* a finished item, *when* its pull request is read, *then* every part named in OUT-2 is present.
- *Given* a search of tudun's source for the host's merge and auto-merge operations, *then* there are no matches. This is a test in the suite.
- *Given* a repository whose branch protection cannot be read, *when* `tudun doctor` runs, *then* the result is *could not check*.
- *Given* a pull request where a person requested changes with a reason, *when* tudun runs, *then* a new commit addresses it and the ledger holds the refusal, the reason and the person.
- *Given* any run, *when* the ledger file is compared with its earlier copy, *then* the earlier copy is a prefix of the new one.

## Out of scope

- Merging, auto-merge and deployment.
- Deciding who may approve. The host's rules decide.

## Open questions

- Whether the ledger is committed to the target repository or kept outside it. Committed is easier to audit and adds noise to history. If it is committed, a record has to travel on the item's own branch, because SAF-13 allows tudun no other push.
- What `notify` uses besides a comment on the source item in the first release.
