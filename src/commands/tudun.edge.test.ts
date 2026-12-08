import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import type { CommandRequest, CommandResult } from '../edge/run-command.ts';
import type { CommandEnvironment } from './command-environment.ts';
import { runTudun } from './tudun.ts';

interface Session {
  readonly environment: CommandEnvironment;
  readonly printed: string[];
  readonly printedErrors: string[];
  readonly commandsStarted: CommandRequest[];
}

let repositoryDirectory: string;

beforeEach(async () => {
  repositoryDirectory = await mkdtemp(join(tmpdir(), 'tudun-cli-'));
});

afterEach(async () => {
  await rm(repositoryDirectory, { recursive: true, force: true });
});

function startSession(
  commandResult: CommandResult = { kind: 'notStarted', reason: 'no gh here' },
): Session {
  const printed: string[] = [];
  const printedErrors: string[] = [];
  const commandsStarted: CommandRequest[] = [];
  return {
    printed,
    printedErrors,
    commandsStarted,
    environment: {
      repositoryDirectory,
      runCommand: (request) => {
        commandsStarted.push(request);
        return Promise.resolve(commandResult);
      },
      print: (line) => printed.push(line),
      printError: (line) => printedErrors.push(line),
    },
  };
}

async function writeConfiguration(yamlText: string): Promise<void> {
  await mkdir(join(repositoryDirectory, '.tudun'), { recursive: true });
  await writeFile(join(repositoryDirectory, '.tudun', 'config.yml'), yamlText);
}

async function writeNote(name: string, text: string): Promise<void> {
  await mkdir(join(repositoryDirectory, 'vault'), { recursive: true });
  await writeFile(join(repositoryDirectory, 'vault', name), text);
}

async function listEverything(): Promise<string[]> {
  return (await readdir(repositoryDirectory, { recursive: true })).sort();
}

const fiveTasksTwoMarked = [
  '- [ ] Buy milk',
  '- [ ] #tudun Fix the login redirect [repository:: acme/shop]',
  '    After signing in the user lands on the home page.',
  '- [x] #tudun Already finished',
  '- [ ] Call the bank',
  '- [ ] #tudun Add a health endpoint',
  '',
].join('\n');

describe('tudun run --dry-run', () => {
  // SRC-2, and the M1 "done when": the same items a person would list.
  it('lists the marked open tasks of a vault and no others', async () => {
    await writeConfiguration(
      'sources:\n  obsidian:\n    vault: vault\ndefault_repository: acme/default\n',
    );
    await writeNote('today.md', fiveTasksTwoMarked);
    const session = startSession();

    const exitCode = await runTudun(['run', '--dry-run'], session.environment);

    const report = session.printed.join('\n');
    assert.equal(exitCode, 0);
    assert.match(report, /Would pick up 2 work items:/);
    assert.match(report, /Fix the login redirect\n {4}lands in: acme\/shop/);
    assert.match(report, /Add a health endpoint\n {4}lands in: acme\/default/);
    assert.doesNotMatch(report, /Buy milk|Already finished|Call the bank/);
  });

  // ALL-4
  it('writes nothing', async () => {
    await writeConfiguration('sources:\n  obsidian:\n    vault: vault\n');
    await writeNote('today.md', fiveTasksTwoMarked);
    const before = await listEverything();
    const noteBefore = await readFile(join(repositoryDirectory, 'vault', 'today.md'), 'utf8');

    await runTudun(['run', '--dry-run'], startSession().environment);

    assert.deepEqual(await listEverything(), before);
    assert.equal(
      await readFile(join(repositoryDirectory, 'vault', 'today.md'), 'utf8'),
      noteBefore,
    );
  });

  // SRC-8
  it('reports a task with no target repository as incomplete', async () => {
    await writeConfiguration('sources:\n  obsidian:\n    vault: vault\n');
    await writeNote('today.md', '- [ ] #tudun Add a health endpoint\n');
    const session = startSession();

    const exitCode = await runTudun(['run', '--dry-run'], session.environment);

    const report = session.printed.join('\n');
    assert.equal(exitCode, 0);
    assert.match(report, /Would pick up 0 work items\./);
    assert.match(report, /Incomplete, would be left alone \(1\):/);
    assert.match(report, /default_repository/);
  });

  // SRC-7
  it('still lists the vault when GitHub cannot be reached, and names GitHub', async () => {
    await writeConfiguration(
      'sources:\n  obsidian:\n    vault: vault\n  github:\n    repositories: [acme/shop]\ndefault_repository: acme/shop\n',
    );
    await writeNote('today.md', '- [ ] #tudun Add a health endpoint\n');
    const session = startSession({ kind: 'notStarted', reason: 'no gh here' });

    const exitCode = await runTudun(['run', '--dry-run'], session.environment);

    const report = session.printed.join('\n');
    assert.equal(exitCode, 1);
    assert.match(report, /Would pick up 1 work item:/);
    assert.match(report, /Could not be read \(1 source\):\n {2}github: /);
  });

  it('lists a GitHub issue returned by gh', async () => {
    await writeConfiguration('sources:\n  github:\n    repositories: [acme/shop]\n');
    const issues = [
      {
        number: 12,
        title: 'Checkout total is wrong',
        body: 'Details',
        labels: [{ name: 'tudun' }],
        url: 'https://github.com/acme/shop/issues/12',
      },
    ];
    const session = startSession({
      kind: 'finished',
      exitCode: 0,
      stdout: JSON.stringify(issues),
      stderr: '',
    });

    const exitCode = await runTudun(['run', '--dry-run'], session.environment);

    assert.equal(exitCode, 0);
    assert.match(
      session.printed.join('\n'),
      /github {2}acme\/shop#12\n {4}Checkout total is wrong\n {4}lands in: acme\/shop/,
    );
    assert.equal(session.commandsStarted.length, 1);
  });

  // S-1
  it('prints a title with terminal escape codes as plain text', async () => {
    await writeConfiguration(
      'sources:\n  obsidian:\n    vault: vault\ndefault_repository: acme/shop\n',
    );
    await writeNote('today.md', '- [ ] #tudun Fix\u001b[2J the screen\n');
    const session = startSession();

    await runTudun(['run', '--dry-run'], session.environment);

    assert.ok(!session.printed.join('\n').includes('\u001b'));
  });

  // STD-8
  it('stops on a misspelled key and names the key and its line', async () => {
    await writeConfiguration('sources: {}\nouput: pr\n');
    const session = startSession();

    const exitCode = await runTudun(['run', '--dry-run'], session.environment);

    assert.equal(exitCode, 1);
    assert.match(
      session.printedErrors.join('\n'),
      /\.tudun\/config\.yml: line 2: .*"ouput".*"output"/,
    );
    assert.deepEqual(session.printed, []);
  });

  it('says how to start when there is no configuration', async () => {
    const session = startSession();

    const exitCode = await runTudun(['run', '--dry-run'], session.environment);

    assert.equal(exitCode, 1);
    assert.match(session.printedErrors.join('\n'), /tudun init/);
  });

  it('says so when no source is configured', async () => {
    await writeConfiguration('output: pr\n');
    const session = startSession();

    const exitCode = await runTudun(['run', '--dry-run'], session.environment);

    assert.equal(exitCode, 1);
    assert.match(session.printedErrors.join('\n'), /No source is configured/);
  });
});

describe('tudun run', () => {
  // ALL-3
  it('refuses to run without --dry-run and says nothing was started', async () => {
    const session = startSession();

    const exitCode = await runTudun(['run'], session.environment);

    assert.equal(exitCode, 2);
    assert.match(session.printedErrors.join('\n'), /Nothing was read or started/);
  });
});

describe('tudun init', () => {
  // STD-5, STD-7
  it('creates the skeleton, then leaves every file alone on a second run', async () => {
    const first = startSession();
    const second = startSession();

    const firstExitCode = await runTudun(['init'], first.environment);
    const secondExitCode = await runTudun(['init'], second.environment);

    assert.equal(firstExitCode, 0);
    assert.equal(secondExitCode, 0);
    assert.ok(first.printed.some((line) => /created\s+AGENTS\.md/.test(line)));
    assert.equal(second.printed.length, 10);
    assert.ok(second.printed.every((line) => line.includes('left alone')));
  });

  it('writes a configuration that tudun itself accepts', async () => {
    await runTudun(['init'], startSession().environment);
    const session = startSession();

    await runTudun(['run', '--dry-run'], session.environment);

    assert.match(session.printedErrors.join('\n'), /No source is configured/);
  });

  // ALL-4
  it('writes nothing with --dry-run', async () => {
    const session = startSession();

    const exitCode = await runTudun(['init', '--dry-run'], session.environment);

    assert.equal(exitCode, 0);
    assert.deepEqual(await listEverything(), []);
    assert.ok(session.printed.some((line) => /would create\s+AGENTS\.md/.test(line)));
  });
});

describe('tudun', () => {
  it('rejects a command it does not know', async () => {
    const session = startSession();

    const exitCode = await runTudun(['merge'], session.environment);

    assert.equal(exitCode, 2);
    assert.match(session.printedErrors.join('\n'), /Unknown command `merge`/);
  });

  it('rejects an option it does not know', async () => {
    const exitCode = await runTudun(['run', '--force'], startSession().environment);

    assert.equal(exitCode, 2);
  });

  it('prints its version', async () => {
    const session = startSession();

    await runTudun(['--version'], session.environment);

    assert.match(session.printed.join(''), /^\d+\.\d+\.\d+/);
  });
});
