import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { CommandRequest, CommandResult, RunCommand } from '../../edge/run-command.ts';
import type { ItemState, WorkItem } from '../../core/work-item.ts';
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
      'number,title,body,labels,url,comments',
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
          comments: [],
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

const tudunMarker = '<!-- tudun -->';

describe('createGithubSource reading comments and tudun labels', () => {
  // SRC-3
  it('maps the comment bodies in the order gh gave them', async () => {
    const gh = fakeGh(
      issuesJson({
        number: 1,
        title: 't',
        comments: [{ body: 'first' }, { body: 'second' }, { body: 'third' }],
      }),
    );

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.deepEqual(reading.kind === 'read' && reading.workItems[0]?.comments, [
      'first',
      'second',
      'third',
    ]);
  });

  // SRC-4, TRI-7
  it('leaves out a comment that tudun wrote itself', async () => {
    const gh = fakeGh(
      issuesJson({
        number: 1,
        title: 't',
        comments: [
          { body: 'a person wrote this' },
          { body: `This is not ready.\n\n${tudunMarker}` },
          { body: 'and so did this' },
        ],
      }),
    );

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.deepEqual(reading.kind === 'read' && reading.workItems[0]?.comments, [
      'a person wrote this',
      'and so did this',
    ]);
  });

  it('ignores comment entries that are not objects with a text body', async () => {
    const gh = fakeGh(
      issuesJson({
        number: 1,
        title: 't',
        comments: ['loose text', { body: 7 }, null, { author: 'x' }, { body: 'kept' }],
      }),
    );

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.deepEqual(reading.kind === 'read' && reading.workItems[0]?.comments, ['kept']);
  });

  it('gives no comments when the field is missing or is not a list', async () => {
    const gh = fakeGh(
      issuesJson({ number: 1, title: 'a' }, { number: 2, title: 'b', comments: 'nope' }),
    );

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.deepEqual(
      reading.kind === 'read' && reading.workItems.map((workItem) => workItem.comments),
      [[], []],
    );
  });

  // TRI-7
  it('leaves out every label that starts with "tudun:" whatever its case', async () => {
    const gh = fakeGh(
      issuesJson({
        number: 1,
        title: 't',
        labels: [
          { name: 'tudun' },
          { name: 'tudun: needs information' },
          { name: 'Tudun: Ready' },
          { name: 'tudun:out of scope' },
          { name: 'tudunesque' },
          { name: 'bug' },
        ],
      }),
    );

    const reading = await createGithubSource(configuration, gh.runCommand).readWorkItems();

    assert.deepEqual(reading.kind === 'read' && reading.workItems[0]?.labels, [
      'tudunesque',
      'bug',
    ]);
  });
});

const issue = {
  id: 'acme/shop#42',
  source: 'github',
  title: 'Add a search box',
  body: 'Needs a field.',
  labels: [],
  comments: [],
} satisfies WorkItem;

const labelCreateCalls = [
  [
    'label',
    'create',
    'tudun: needs information',
    '--repo',
    'acme/shop',
    '--description',
    'Set by tudun',
  ],
  ['label', 'create', 'tudun: ready', '--repo', 'acme/shop', '--description', 'Set by tudun'],
  [
    'label',
    'create',
    'tudun: out of scope',
    '--repo',
    'acme/shop',
    '--description',
    'Set by tudun',
  ],
];

function allSucceed(count: number): readonly CommandResult[] {
  return Array.from({ length: count }, () => finished(''));
}

function failedReason(result: { kind: string; reason?: string }): string {
  assert.equal(result.kind, 'failed');
  assert.ok(result.reason !== undefined);
  return result.reason;
}

describe('createGithubSource postUpdate', () => {
  // SRC-4, SRC-13
  it('creates the three labels, then edits the labels, for a state without words', async () => {
    const gh = fakeGh(...allSucceed(4));

    const result = await createGithubSource(configuration, gh.runCommand).postUpdate(issue, {
      state: 'ready',
    });

    assert.deepEqual(result, { kind: 'written' });
    assert.deepEqual(
      gh.requests.map((request) => request.arguments),
      [
        ...labelCreateCalls,
        [
          'issue',
          'edit',
          '42',
          '--repo',
          'acme/shop',
          '--add-label',
          'tudun: ready',
          '--remove-label',
          'tudun: needs information,tudun: out of scope',
        ],
      ],
    );
  });

  // SRC-13
  it('adds the label of the state and removes the other two, for each state', async () => {
    const expected: readonly [ItemState, string, string][] = [
      ['needsInformation', 'tudun: needs information', 'tudun: ready,tudun: out of scope'],
      ['ready', 'tudun: ready', 'tudun: needs information,tudun: out of scope'],
      ['outOfScope', 'tudun: out of scope', 'tudun: needs information,tudun: ready'],
    ];

    for (const [state, added, removed] of expected) {
      const gh = fakeGh(...allSucceed(4));
      const update = { state };

      await createGithubSource(configuration, gh.runCommand).postUpdate(issue, update);

      assert.deepEqual(gh.requests[3]?.arguments, [
        'issue',
        'edit',
        '42',
        '--repo',
        'acme/shop',
        '--add-label',
        added,
        '--remove-label',
        removed,
      ]);
    }
  });

  // SRC-4
  it('comments last, with the text and the marker after a blank line', async () => {
    const gh = fakeGh(...allSucceed(5));

    const result = await createGithubSource(configuration, gh.runCommand).postUpdate(issue, {
      state: 'needsInformation',
      text: 'One thing is missing.',
    });

    assert.deepEqual(result, { kind: 'written' });
    assert.equal(gh.requests.length, 5);
    assert.deepEqual(
      gh.requests.slice(0, 3).map((request) => request.arguments),
      labelCreateCalls,
    );
    assert.equal(gh.requests[3]?.arguments[1], 'edit');
    assert.deepEqual(gh.requests[4]?.arguments, [
      'issue',
      'comment',
      '42',
      '--repo',
      'acme/shop',
      '--body',
      'One thing is missing.\n\n<!-- tudun -->',
    ]);
  });

  // SRC-13
  it('never passes --body to issue edit and never closes or deletes anything', async () => {
    const gh = fakeGh(...allSucceed(5));

    await createGithubSource(configuration, gh.runCommand).postUpdate(issue, {
      state: 'outOfScope',
      text: 'Not for this repository.',
    });

    const edit = gh.requests.find((request) => request.arguments[1] === 'edit');
    assert.ok(edit !== undefined);
    assert.ok(!edit.arguments.includes('--body'));
    const everyArgument = gh.requests.flatMap((request) => request.arguments);
    assert.ok(everyArgument.every((argument) => !/^(close|delete|merge|reopen)$/.test(argument)));
  });

  it('uses the same command, environment names and time limit as reading', async () => {
    const gh = fakeGh(...allSucceed(5));

    await createGithubSource(configuration, gh.runCommand).postUpdate(issue, {
      state: 'ready',
      text: 'Go.',
    });

    for (const request of gh.requests) {
      assert.equal(request.command, 'gh');
      assert.deepEqual(request.environmentNames, githubCommandEnvironmentNames);
      assert.equal(request.timeoutMilliseconds, 30_000);
    }
  });

  // S-7
  it('redacts a secret-shaped string in the text before it is written', async () => {
    const secret = 'ghp_' + 'x'.repeat(36);
    const gh = fakeGh(...allSucceed(5));

    await createGithubSource(configuration, gh.runCommand).postUpdate(issue, {
      state: 'needsInformation',
      text: `Do not paste ${secret} here.`,
    });

    const body = gh.requests[4]?.arguments.at(-1);
    assert.ok(body !== undefined);
    assert.ok(!body.includes(secret));
    assert.equal(body, 'Do not paste [redacted] here.\n\n<!-- tudun -->');
  });

  // S-10
  it('refuses an item from another source and starts nothing', async () => {
    const gh = fakeGh();

    const result = await createGithubSource(configuration, gh.runCommand).postUpdate(
      { ...issue, source: 'obsidian' },
      { state: 'ready' },
    );

    assert.match(failedReason(result), /obsidian/);
    assert.equal(gh.requests.length, 0);
  });

  // S-10
  it('refuses an id that is not owner/name#number and starts nothing', async () => {
    const badIds = [
      'acme/shop',
      'acme/shop#',
      'acme/shop#4x',
      'acme/shop#-1',
      '#42',
      'acme/shop#4 2',
    ];

    for (const id of badIds) {
      const gh = fakeGh();

      const result = await createGithubSource(configuration, gh.runCommand).postUpdate(
        { ...issue, id },
        { state: 'ready' },
      );

      assert.match(failedReason(result), /owner\/name#number/, id);
      assert.equal(gh.requests.length, 0, id);
    }
  });

  // S-10
  it('refuses a repository that is not in the configuration and starts nothing', async () => {
    const gh = fakeGh();

    const result = await createGithubSource(configuration, gh.runCommand).postUpdate(
      { ...issue, id: 'evil/other#42' },
      { state: 'ready' },
    );

    const reason = failedReason(result);
    assert.match(reason, /evil\/other/);
    assert.match(reason, /repositories/);
    assert.equal(gh.requests.length, 0);
  });

  // SRC-4
  it('stops at a failing label step, names it, and writes no comment', async () => {
    const gh = fakeGh(
      finished(''),
      finished('', 1, '\nHTTP 403: Resource not accessible\nmore detail'),
    );

    const result = await createGithubSource(configuration, gh.runCommand).postUpdate(issue, {
      state: 'needsInformation',
      text: 'Question.',
    });

    const reason = failedReason(result);
    assert.equal(gh.requests.length, 2);
    assert.match(reason, /tudun: ready/);
    assert.match(reason, /acme\/shop#42/);
    assert.match(reason, /exit code 1: HTTP 403: Resource not accessible/);
    assert.doesNotMatch(reason, /more detail/);
  });

  it('goes on when a state label exists already, and leaves that label as it is', async () => {
    const exists = finished('', 1, 'label with name "tudun: ready" already exists');
    const gh = fakeGh(exists, exists, exists, finished(''), finished(''));

    const result = await createGithubSource(configuration, gh.runCommand).postUpdate(issue, {
      state: 'needsInformation',
      text: 'Question.',
    });

    assert.deepEqual(result, { kind: 'written' });
    assert.equal(gh.requests.length, 5);
    assert.ok(gh.requests.every((request) => !request.arguments.includes('--force')));
  });

  it('stops at a failing label edit and writes no comment', async () => {
    const gh = fakeGh(...allSucceed(3), finished('', 1, 'label not found'));

    const result = await createGithubSource(configuration, gh.runCommand).postUpdate(issue, {
      state: 'ready',
      text: 'Go.',
    });

    const reason = failedReason(result);
    assert.equal(gh.requests.length, 4);
    assert.match(reason, /labels/);
    assert.match(reason, /acme\/shop#42/);
    assert.match(reason, /label not found/);
  });

  // C-22
  it('reports a failing comment step by name after the labels were set', async () => {
    const gh = fakeGh(...allSucceed(4), finished('', 1, 'HTTP 502 Bad Gateway'));

    const result = await createGithubSource(configuration, gh.runCommand).postUpdate(issue, {
      state: 'needsInformation',
      text: 'Question.',
    });

    const reason = failedReason(result);
    assert.equal(gh.requests.length, 5);
    assert.match(reason, /comment/);
    assert.match(reason, /acme\/shop#42/);
    assert.match(reason, /HTTP 502 Bad Gateway/);
  });

  it('reports a command that could not start, a time-out and a stop, each naming the issue', async () => {
    const outcomes: readonly [CommandResult, RegExp][] = [
      [{ kind: 'notStarted', reason: 'spawn gh ENOENT' }, /gh auth login/],
      [{ kind: 'timedOut' }, /30 seconds/],
      [{ kind: 'stopped', reason: 'it was ended by the signal SIGKILL' }, /SIGKILL/],
    ];

    for (const [outcome, expected] of outcomes) {
      const gh = fakeGh(outcome);

      const result = await createGithubSource(configuration, gh.runCommand).postUpdate(issue, {
        state: 'ready',
      });

      const reason = failedReason(result);
      assert.match(reason, expected);
      assert.match(reason, /acme\/shop#42/);
      assert.equal(gh.requests.length, 1);
    }
  });
});
