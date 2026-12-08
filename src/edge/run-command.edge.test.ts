import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { runCommand } from './run-command.ts';

const node = process.execPath;

function nodeScript(script: string, environmentNames: readonly string[] = []) {
  return {
    command: node,
    arguments: ['-e', script],
    environmentNames,
    timeoutMilliseconds: 10_000,
  };
}

describe('runCommand', () => {
  it('returns the output and exit code of a program that finishes', async () => {
    const result = await runCommand(nodeScript('console.log("hello"); process.exit(3)'));

    assert.deepEqual(result, { kind: 'finished', exitCode: 3, stdout: 'hello\n', stderr: '' });
  });

  it('reports a program that does not exist as not started', async () => {
    const result = await runCommand({ ...nodeScript(''), command: 'tudun-no-such-program' });

    assert.equal(result.kind, 'notStarted');
  });

  // C-22
  it('reports a program that writes too much output as stopped, not as missing', async () => {
    const script = 'process.stdout.write("x".repeat(17 * 1024 * 1024))';

    const result = await runCommand(nodeScript(script));

    assert.equal(result.kind, 'stopped');
  });

  it('does not start a program named by a relative path', async () => {
    const result = await runCommand({ ...nodeScript(''), command: './node' });

    assert.equal(result.kind, 'notStarted');
  });

  // S-6
  it('hides environment variables that were not allowed', async () => {
    process.env.TUDUN_TEST_HIDDEN = 'hidden';
    process.env.TUDUN_TEST_SHOWN = 'shown';
    const script = 'console.log(process.env.TUDUN_TEST_HIDDEN, process.env.TUDUN_TEST_SHOWN)';

    const result = await runCommand(nodeScript(script, ['TUDUN_TEST_SHOWN']));

    assert.deepEqual(result, {
      kind: 'finished',
      exitCode: 0,
      stdout: 'undefined shown\n',
      stderr: '',
    });
  });

  it('stops a program that runs past its time limit', async () => {
    const request = { ...nodeScript('setTimeout(() => {}, 60000)'), timeoutMilliseconds: 300 };

    const result = await runCommand(request);

    assert.deepEqual(result, { kind: 'timedOut' });
  });
});
