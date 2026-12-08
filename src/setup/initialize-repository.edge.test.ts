import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, type TestContext } from 'node:test';

import { defaultStandardsPaths, type StandardsPaths } from '../core/configuration.ts';
import { initializeRepository, type FileOutcome } from './initialize-repository.ts';

// STD-1, in this order.
const defaultFilesInOrder = [
  'AGENTS.md',
  'docs/architecture.md',
  'docs/adr/README.md',
  'docs/adr/template.md',
  'docs/standards/code.md',
  'docs/standards/security.md',
  'docs/standards/quality.md',
  '.tudun/config.yml',
  '.tudun/ticket-template.md',
  '.tudun/skills/README.md',
];

async function makeDirectory(context: TestContext): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'tudun-init-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

function initialize(repositoryDirectory: string, standards = defaultStandardsPaths) {
  return initializeRepository({ repositoryDirectory, standards, dryRun: false });
}

function pathsOf(outcomes: readonly FileOutcome[]): string[] {
  return outcomes.map((outcome) => outcome.path);
}

function reasonOf(outcomes: readonly FileOutcome[]): string {
  const reasons = outcomes.flatMap((outcome) =>
    outcome.kind === 'failed' ? [outcome.reason] : [],
  );
  return reasons.join(' ');
}

function kindsOf(outcomes: readonly FileOutcome[]): string[] {
  return outcomes.map((outcome) => outcome.kind);
}

describe('initializeRepository', () => {
  // STD-1, STD-5, STD-7
  it('creates every file in an empty directory and reports each as created in a fixed order', async (context) => {
    const directory = await makeDirectory(context);

    const outcomes = await initialize(directory);

    assert.deepEqual(
      outcomes,
      defaultFilesInOrder.map((path) => ({ kind: 'created', path })),
    );
    for (const path of defaultFilesInOrder) {
      assert.notEqual((await readFile(join(directory, path), 'utf8')).length, 0, path);
    }
  });

  // STD-5
  it('leaves an existing file byte for byte unchanged and reports it as left alone', async (context) => {
    const directory = await makeDirectory(context);
    const original = Buffer.from([0x23, 0x20, 0x6d, 0x69, 0x6e, 0x65, 0x0d, 0x0a, 0xff, 0x00]);
    await writeFile(join(directory, 'AGENTS.md'), original);

    const outcomes = await initialize(directory);

    assert.deepEqual(outcomes[0], { kind: 'leftAlone', path: 'AGENTS.md' });
    assert.deepEqual(kindsOf(outcomes.slice(1)), Array(9).fill('created'));
    assert.deepEqual(await readFile(join(directory, 'AGENTS.md')), original);
  });

  // STD-5
  it('creates nothing on a second run and reports everything as left alone', async (context) => {
    const directory = await makeDirectory(context);
    await initialize(directory);

    const outcomes = await initialize(directory);

    assert.deepEqual(
      outcomes,
      defaultFilesInOrder.map((path) => ({ kind: 'leftAlone', path })),
    );
  });

  // ALL-4
  it('writes nothing in a dry run and reports what would be created', async (context) => {
    const directory = await makeDirectory(context);

    const outcomes = await initializeRepository({
      repositoryDirectory: directory,
      standards: defaultStandardsPaths,
      dryRun: true,
    });

    assert.deepEqual(
      outcomes,
      defaultFilesInOrder.map((path) => ({ kind: 'wouldCreate', path })),
    );
    assert.deepEqual(await readdir(directory), []);
  });

  // ALL-4, STD-5
  it('reports an existing file as left alone in a dry run', async (context) => {
    const directory = await makeDirectory(context);
    await writeFile(join(directory, 'AGENTS.md'), 'mine');

    const outcomes = await initializeRepository({
      repositoryDirectory: directory,
      standards: defaultStandardsPaths,
      dryRun: true,
    });

    assert.deepEqual(outcomes[0], { kind: 'leftAlone', path: 'AGENTS.md' });
    assert.deepEqual(await readdir(directory), ['AGENTS.md']);
  });

  // STD-2
  it('writes to the configured paths and names them in the index', async (context) => {
    const directory = await makeDirectory(context);
    const standards: StandardsPaths = {
      index: 'CLAUDE.md',
      architecture: 'handbook/architecture.md',
      decisions: 'handbook/decisions',
      code: 'handbook/code.md',
      security: 'handbook/security.md',
      quality: 'handbook/quality.md',
    };

    const outcomes = await initialize(directory, standards);

    assert.deepEqual(pathsOf(outcomes).slice(0, 7), [
      'CLAUDE.md',
      'handbook/architecture.md',
      'handbook/decisions/README.md',
      'handbook/decisions/template.md',
      'handbook/code.md',
      'handbook/security.md',
      'handbook/quality.md',
    ]);
    const index = await readFile(join(directory, 'CLAUDE.md'), 'utf8');
    for (const path of [
      'handbook/architecture.md',
      'handbook/decisions/README.md',
      'handbook/code.md',
      'handbook/security.md',
      'handbook/quality.md',
    ]) {
      assert.ok(index.includes(path), `the index names ${path}`);
    }
    assert.ok(!index.includes('docs/'), 'the index no longer names a default path');
  });

  // S-3
  it('refuses a standards path outside the repository and still creates the other files', async (context) => {
    const parent = await makeDirectory(context);
    const repository = join(parent, 'repository');
    await mkdir(repository);

    const outcomes = await initialize(repository, {
      ...defaultStandardsPaths,
      architecture: '../outside.md',
    });

    assert.deepEqual(kindsOf(outcomes).slice(1, 2), ['failed']);
    assert.deepEqual(pathsOf(outcomes).slice(1, 2), ['../outside.md']);
    assert.deepEqual(
      kindsOf(outcomes.filter((_, position) => position !== 1)),
      Array(9).fill('created'),
    );
    assert.deepEqual((await readdir(parent)).sort(), ['repository']);
  });

  // S-3
  it('writes nothing through a linked directory that leads outside the repository', async (context) => {
    const parent = await makeDirectory(context);
    const repository = join(parent, 'repository');
    const elsewhere = join(parent, 'elsewhere');
    await mkdir(repository);
    await mkdir(elsewhere);
    // A junction needs no special rights on Windows; elsewhere the type is ignored.
    await symlink(elsewhere, join(repository, 'docs'), 'junction');

    const outcomes = await initialize(repository);

    const underDocs = outcomes.filter((outcome) => outcome.path.startsWith('docs/'));
    assert.equal(underDocs.length, 6);
    assert.ok(underDocs.every((outcome) => outcome.kind === 'failed'));
    assert.deepEqual(await readdir(elsewhere), []);
  });

  // STD-7
  it('reports a file that cannot be written as failed, naming the path and the error code, and goes on', async (context) => {
    const directory = await makeDirectory(context);
    await writeFile(join(directory, 'docs'), 'a file where a directory is needed');

    const outcomes = await initialize(directory);

    assert.deepEqual(kindsOf(outcomes), [
      'created',
      'failed',
      'failed',
      'failed',
      'failed',
      'failed',
      'failed',
      'created',
      'created',
      'created',
    ]);
    assert.match(reasonOf(outcomes), /docs\/architecture\.md.*\bE[A-Z]+\b/);
  });

  // STD-6
  it('writes templates that hold prompts for the team to answer', async (context) => {
    const directory = await makeDirectory(context);

    const outcomes = await initialize(directory);

    for (const path of pathsOf(outcomes).filter((name) => name.endsWith('.md'))) {
      const text = await readFile(join(directory, path), 'utf8');
      assert.ok(text.includes('> To answer:'), `${path} has a prompt`);
    }
  });

  // STD-6, S-1
  it('ships a configuration that only sets the safe defaults and holds no secret', async (context) => {
    const directory = await makeDirectory(context);
    await initialize(directory);

    const text = await readFile(join(directory, '.tudun/config.yml'), 'utf8');

    const activeLines = text
      .split('\n')
      .filter((line) => line.trim() !== '' && !line.startsWith('#'));
    assert.deepEqual(activeLines, ['output: pr', 'plan_approval: always']);
    assert.match(text, /Secrets never go in this file/);
  });
});
