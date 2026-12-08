# 0004: Node runs the TypeScript, tests included

Status: accepted

## Context

[ADR 0001](0001-typescript.md) chose TypeScript. That leaves the toolchain: how tests run, which compiler version, and how many development dependencies a contributor has to install and trust. The security standard asks for few dependencies (S-12), and the code standard asks for no dependency where a few lines or the platform will do (C-19).

Node 24 and later run `.ts` files directly by removing the type annotations, and ship a test runner and an assertion library.

## Decision

Tests run on Node's own test runner (`node --test`) against the `.ts` sources, with `node:assert`. The compiler is used only to check types and to build the published `dist/`. Source files import each other with the `.ts` extension, and the compiler rewrites those to `.js` in the build. The minimum Node version is 24.

The compiler is TypeScript 6.0, not 7.0, because the type-aware lint rules (typescript-eslint) do not support 7.0 yet.

The only runtime dependency is `yaml`, for reading the configuration file with line numbers.

## Why

- No test framework to install, configure or keep up to date, and none in the supply chain.
- The tests run the same files a reader sees. There is no build step between an edit and a test run.
- Type-aware lint rules catch real mistakes, such as a promise nobody waits for. They are worth more to this code base than the newest compiler.

## Rejected

- **Vitest.** Better watch mode and mocking helpers, but it brings a bundler and some sixty packages for features this code base is designed not to need: the logic takes values and returns values (C-17).
- **TypeScript 7.0 with no type-aware lint.** Faster type checks on a code base that already checks in a few seconds.
- **A hand-written YAML reader.** The configuration must be reported with line numbers (STD-8), and YAML has enough corners that a small reader would get some wrong.

## Cost

Only syntax that can be erased is allowed: no `enum`, no parameter properties, no namespaces. The compiler enforces this. Node versions older than 24 cannot run tudun. Moving to TypeScript 7.0 waits for the lint tooling.
