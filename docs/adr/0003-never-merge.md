# 0003: tudun never merges

Status: accepted

## Context

The value of the tool rests on one promise: a person approves every change. A setting that turns the promise off would, sooner or later, be turned off.

## Decision

There is no merge operation in tudun's code and no configuration key that adds one. Approvals and refusals are read from the host's review records and written to the ledger with the reason.

## Why

A rule that is absent from the code cannot be misconfigured. Reading approvals from the host means the host's own access rules decide who may approve, and tudun keeps no second list that could drift.

## What this does not guarantee

The agent needs permission to push branches, and on most hosts the same permission can merge. tudun cannot take that away. The guarantee comes from branch protection that requires a human review. `tudun doctor` checks for it and reports plainly when it is missing or cannot be read.

## Cost

Teams that want small changes merged automatically will have to do that with their host's own features, outside tudun.
