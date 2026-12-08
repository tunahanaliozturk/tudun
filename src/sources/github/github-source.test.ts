import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { CommandRequest, CommandResult, RunCommand } from '../../edge/run-command.ts';
import { createGithubSource, githubCommandEnvironmentNames } from './github-source.ts';

const configuration = { repositories: ['acme/shop'], label: 'tudun' };

function finished(stdout: string, exitCode = 0, stderr = ''): CommandResult {
  return { kind: 'finished', exitCode, stdout, stderr };
}

function issuesJson(...issues: readonly unknown[]): CommandResult {
  return finished(JSON.stringify(issues));
}

/** A fake `gh` that answers each call with the next prepared result and remembers the requests. */
function fakeGh(...results: readonly CommandResult[]) {
  const requests: CommandRequest[] = [];
  const runCommand: RunCommand = (request) => {
    requests.push(request);
    const result = results[requests.length - 1];
    return Promise.resolve(result ?? { kind: 'notStarted', reason: 'no result prepared' });
  };
  return { runCommand, requests };
}

function unreachableReason(reading: { kind: string; reason?: string }): string {
  assert.equal(reading.kind, 'unreachable');
  assert.ok(reading.reason !== undefined);
  return reading.reason;
}

/** Everything below U+0020 except tab, and U+007F. */
function hasForbiddenControlCharacter(text: string): boolean {
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if ((code < 0x20 && code !== 0x09) || code === 0x7f) {
      return true;
    }
  }
  return false;
}

describe('createGithubSource', () => {
  it('is named github', () => {
    assert.equal(createGithubSource(configuration, fakeGh().runCommand).name, 'github');
  });

  // SRC-2, SRC-12, S-2
  it('asks gh for open issues with the label, repository and label as separate arguments', async () => {
    const gh = fakeGh(issuesJson());

    await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.equal(gh.requests.length, 1);
    assert.equal(gh.requests[0]?.command, 'gh');
    assert.deepEqual(gh.requests[0].arguments, [
      'issue',
      'list',
      '--repo',
      'acme/shop',
      '--label',
      'tudun',
      '--state',
      'open',
      '--limit',
      '200',
      '--json',
      'number,title,body,labels,url',
    ]);
    assert.equal(gh.requests[0].timeoutMilliseconds, 30_000);
  });

  // S-6
  it('never asks for more environment names than the allowed list', async () => {
    const gh = fakeGh(issuesJson());

    await createGithubSource(configuration, gh.runCommand).readWorkItems();

    const asked = gh.requests[0]?.environmentNames;
    assert.ok(asked !== undefined && asked.length > 0);
    assert.deepEqual(asked, githubCommandEnvironmentNames);
    assert.ok(asked.every((name) => githubCommandEnvironmentNames.includes(name)));
  });

  // SRC-3
  it('turns an issue into a work item with every field', async () => {
    const gh = fakeGh(
      issuesJson({
        number: 42,
        title: 'Add a search box',
        body: 'Needs a field on the home page.',
        labels: [{ name: 'tudun' }, { name: 'frontend' }],
        url: 'https://github.com/acme/shop/issues/42',
      }),
    );

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.deepEqual(reading, {
      kind: 'read',
      source: 'github',
      workItems: [
        {
          id: 'acme/shop#42',
          source: 'github',
          title: 'Add a search box',
          body: 'Needs a field on the home page.',
          labels: ['frontend'],
          url: 'https://github.com/acme/shop/issues/42',
          repository: 'acme/shop',
        },
      ],
    });
  });

  // SRC-3
  it('removes the marker label from the labels whatever its case', async () => {
    const gh = fakeGh(
      issuesJson({ number: 1, title: 't', body: '', labels: [{ name: 'TUDUN' }, { name: 'bug' }] }),
    );

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.deepEqual(reading.kind === 'read' && reading.workItems[0]?.labels, ['bug']);
  });

  it('turns a missing or null body into an empty string', async () => {
    const gh = fakeGh(
      issuesJson({ number: 1, title: 'a', body: null, labels: [] }, { number: 2, title: 'b' }),
    );

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.deepEqual(
      reading.kind === 'read' && reading.workItems.map((workItem) => workItem.body),
      ['', ''],
    );
  });

  it('ignores label entries that are not objects with a text name', async () => {
    const gh = fakeGh(
      issuesJson({ number: 1, title: 'a', labels: ['bug', { name: 7 }, null, { name: 'ok' }] }),
    );

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.deepEqual(reading.kind === 'read' && reading.workItems[0]?.labels, ['ok']);
  });

  it('leaves the url out when the issue has none', async () => {
    const gh = fakeGh(issuesJson({ number: 1, title: 'a' }));

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.equal(reading.kind === 'read' && 'url' in (reading.workItems[0] ?? {}), false);
  });

  it('reads the repositories in order and joins their items', async () => {
    const gh = fakeGh(
      issuesJson({ number: 1, title: 'first' }),
      issuesJson({ number: 2, title: 'second' }),
    );
    const source = createGithubSource(
      { repositories: ['acme/shop', 'acme/api'], label: 'tudun' },
      gh.runCommand,
    );

    const reading = await source.readWorkItems();

    assert.deepEqual(
      gh.requests.map((request) => request.arguments[3]),
      ['acme/shop', 'acme/api'],
    );
    assert.deepEqual(reading.kind === 'read' && reading.workItems.map((workItem) => workItem.id), [
      'acme/shop#1',
      'acme/api#2',
    ]);
  });

  it('reads an empty list as a reading with no items', async () => {
    const reading = await createGithubSource(
      configuration,
      fakeGh(issuesJson()).runCommand,
    ).readWorkItems();

    assert.deepEqual(reading, { kind: 'read', source: 'github', workItems: [] });
  });

  // SRC-7
  it('reports gh as unreachable when the command cannot be started', async () => {
    const gh = fakeGh({ kind: 'notStarted', reason: 'spawn gh ENOENT' });

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    const reason = unreachableReason(reading);
    assert.match(reason, /gh/);
    assert.match(reason, /install GitHub CLI/i);
    assert.match(reason, /gh auth login/);
  });

  // SRC-7
  // C-22
  it('reports gh being stopped with the reason, and does not say to install it', async () => {
    const gh = fakeGh({ kind: 'stopped', reason: 'it wrote more output than tudun accepts' });

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.equal(reading.kind, 'unreachable');
    assert.match(JSON.stringify(reading), /wrote more output/);
    assert.doesNotMatch(JSON.stringify(reading), /Install GitHub CLI/);
  });

  it('reports a time-out naming the repository and the limit', async () => {
    const gh = fakeGh({ kind: 'timedOut' });

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    const reason = unreachableReason(reading);
    assert.match(reason, /acme\/shop/);
    assert.match(reason, /30 seconds/);
  });

  // SRC-7
  it('puts the first non-empty stderr line in the reason when gh fails', async () => {
    const gh = fakeGh(finished('', 1, '\n\nHTTP 404: Not Found (api.github.com)\nmore detail\n'));

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    const reason = unreachableReason(reading);
    assert.match(reason, /acme\/shop/);
    assert.match(reason, /HTTP 404: Not Found/);
    assert.doesNotMatch(reason, /more detail/);
  });

  it('strips control characters from the stderr line and cuts it to 200 characters', async () => {
    const stderr = `bad\u001b[31m\u0007 news\u007f\tdone ${'x'.repeat(500)}`;
    const gh = fakeGh(finished('', 1, stderr));

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    const reason = unreachableReason(reading);
    assert.ok(reason.includes('bad[31m news\tdone x'));
    assert.equal(hasForbiddenControlCharacter(reason), false);
    assert.ok(!reason.includes('x'.repeat(200)));
    assert.ok(reason.includes('x'.repeat(150)));
  });

  it('reports a failure without stderr by its exit code', async () => {
    const gh = fakeGh(finished('', 4, ''));

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.match(unreachableReason(reading), /exit code 4/);
  });

  it('reports output that is not JSON', async () => {
    const gh = fakeGh(finished('this is not json'));

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    const reason = unreachableReason(reading);
    assert.match(reason, /acme\/shop/);
    assert.match(reason, /does not understand/);
    assert.match(reason, /update GitHub CLI/i);
  });

  it('reports JSON that is not an array', async () => {
    const gh = fakeGh(finished('{"number":1,"title":"a"}'));

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.match(unreachableReason(reading), /does not understand/);
  });

  it('reports an element that has no numeric number', async () => {
    const gh = fakeGh(issuesJson({ number: 1, title: 'fine' }, { number: '2', title: 'broken' }));

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.match(unreachableReason(reading), /does not understand/);
  });

  it('reports an element that has no text title', async () => {
    const gh = fakeGh(issuesJson({ number: 1 }));

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.match(unreachableReason(reading), /does not understand/);
  });

  // C-22
  it('reports exactly 200 issues as unreachable because more may exist', async () => {
    const issues = Array.from({ length: 200 }, (_, index) => ({ number: index + 1, title: 't' }));
    const gh = fakeGh(issuesJson(...issues));

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    const reason = unreachableReason(reading);
    assert.match(reason, /acme\/shop/);
    assert.match(reason, /200/);
    assert.match(reason, /narrow the label/i);
  });

  // C-22
  it('stops at the first failing repository and returns no items of the others', async () => {
    const gh = fakeGh(
      issuesJson({ number: 1, title: 'fine' }),
      finished('', 1, 'HTTP 403'),
      issuesJson({ number: 3, title: 'never read' }),
    );
    const source = createGithubSource(
      { repositories: ['acme/shop', 'acme/api', 'acme/web'], label: 'tudun' },
      gh.runCommand,
    );

    const reading = await source.readWorkItems();

    assert.equal(gh.requests.length, 2);
    const reason = unreachableReason(reading);
    assert.match(reason, /acme\/api/);
    assert.doesNotMatch(reason, /acme\/shop/);
  });
});
