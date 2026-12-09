import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { revisionOf } from '../../core/item-revision.ts';
import type { ItemUpdate, SourceReading, UpdateResult, WorkItem } from '../../core/work-item.ts';
import { createObsidianSource } from './obsidian-source.ts';

let directory = '';

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'tudun-obsidian-'));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

async function writeNote(relativePath: string, text: string, root = 'vault'): Promise<void> {
  const file = path.join(directory, root, ...relativePath.split('/'));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
}

function readVault(vault = 'vault'): Promise<SourceReading> {
  return createObsidianSource({ vault, tag: 'tudun' }, directory).readWorkItems();
}

function workItemsOf(reading: SourceReading): readonly WorkItem[] {
  if (reading.kind !== 'read') {
    assert.fail(`expected the vault to be read, got: ${reading.reason}`);
  }
  return reading.workItems;
}

describe('createObsidianSource', () => {
  it('is named obsidian', () => {
    assert.equal(
      createObsidianSource({ vault: 'vault', tag: 'tudun' }, directory).name,
      'obsidian',
    );
  });

  // SRC-2, SRC-3
  it('lists the tagged tasks from nested folders in a stable order', async () => {
    await writeNote('b.md', '- [ ] from b #tudun\n- [ ] untagged\n');
    await writeNote('a/deep/c.md', '- [ ] from c #tudun [repository:: acme/api] #bug\n');
    await writeNote('a.md', '- [ ] from a #tudun\n');
    await writeNote('readme.txt', '- [ ] not a note #tudun\n');

    const workItems = workItemsOf(await readVault());

    assert.deepEqual(
      workItems.map((workItem) => [workItem.id.split('#')[0], workItem.title]),
      [
        ['a.md', 'from a'],
        ['a/deep/c.md', 'from c #bug'],
        ['b.md', 'from b'],
      ],
    );
    assert.deepEqual(workItems[1], {
      id: workItems[1]?.id,
      source: 'obsidian',
      title: 'from c #bug',
      body: '',
      labels: ['bug'],
      comments: [],
      repository: 'acme/api',
    });
  });

  it('skips folders whose name starts with a dot', async () => {
    await writeNote('.obsidian/plugin.md', '- [ ] hidden #tudun\n');
    await writeNote('.trash/old.md', '- [ ] trashed #tudun\n');
    await writeNote('visible.md', '- [ ] shown #tudun\n');

    const titles = workItemsOf(await readVault()).map((workItem) => workItem.title);

    assert.deepEqual(titles, ['shown']);
  });

  it('uses the block id in the id of a task that has one', async () => {
    await writeNote('plan/q1.md', '- [ ] Fix it #tudun ^abc123\n');

    const [workItem] = workItemsOf(await readVault());

    assert.equal(workItem?.id, 'plan/q1.md#^abc123');
  });

  // SRC-10
  it('takes the body from the linked note when the task has no indented text', async () => {
    await writeNote('tasks.md', '- [ ] Do [[Login Plan|the plan]] #tudun\n');
    await writeNote('notes/login plan.md', 'Step one.\nStep two.\n');

    const [workItem] = workItemsOf(await readVault());

    assert.equal(workItem?.body, 'Step one.\nStep two.');
  });

  it('prefers the indented text beneath the task over the linked note', async () => {
    await writeNote('tasks.md', '- [ ] Do [[Plan]] #tudun\n    Own text.\n');
    await writeNote('Plan.md', 'Linked text.\n');

    const [workItem] = workItemsOf(await readVault());

    assert.equal(workItem?.body, 'Own text.');
  });

  it('leaves the body empty when the link matches no note', async () => {
    await writeNote('tasks.md', '- [ ] Do [[Missing]] #tudun\n');

    const [workItem] = workItemsOf(await readVault());

    assert.equal(workItem?.body, '');
  });

  // S-3
  it('does not read a note outside the vault that a link points to', async () => {
    await writeNote('tasks.md', '- [ ] Do [[../secret]] #tudun\n');
    await writeNote('secret.md', 'outside the vault', '.');

    const [workItem] = workItemsOf(await readVault());

    assert.equal(workItem?.body, '');
  });

  // SRC-7
  it('reports a vault that does not exist as unreachable and names the setting', async () => {
    const reading = await readVault('no-such-vault');

    if (reading.kind !== 'unreachable') {
      assert.fail('expected the vault to be unreachable');
    }
    assert.equal(reading.source, 'obsidian');
    assert.match(reading.reason, /no-such-vault/);
    assert.match(reading.reason, /sources\.obsidian\.vault in \.tudun\/config\.yml/);
  });

  it('keeps a task id the same when a line is added above it', async () => {
    await writeNote('tasks.md', '- [ ] Fix it #tudun\n');
    const before = workItemsOf(await readVault());
    await writeNote('tasks.md', '# New heading\n\nSome text.\n- [ ] Fix it #tudun\n');

    const after = workItemsOf(await readVault());

    assert.deepEqual(
      after.map((workItem) => workItem.id),
      before.map((workItem) => workItem.id),
    );
  });

  it('gives tasks with the same title in one note different ids', async () => {
    await writeNote('tasks.md', '- [ ] Same #tudun\n- [ ] Same #tudun\n- [ ] Same #tudun\n');

    const ids = workItemsOf(await readVault()).map((workItem) => workItem.id);

    assert.equal(new Set(ids).size, 3);
    assert.match(ids[1] ?? '', /-2$/);
    assert.match(ids[2] ?? '', /-3$/);
  });
});

describe('postUpdate', () => {
  const question =
    'This is not ready to build yet. 1 thing is missing:\n\n1. **Acceptance criteria**: Add it.';
  const askForInformation: ItemUpdate = { state: 'needsInformation', text: question };

  function createSource() {
    return createObsidianSource({ vault: 'vault', tag: 'tudun' }, directory);
  }

  async function itemsOfNote(): Promise<readonly WorkItem[]> {
    return workItemsOf(await readVault());
  }

  async function firstItem(): Promise<WorkItem> {
    const [workItem] = await itemsOfNote();
    if (workItem === undefined) {
      assert.fail('expected the note to hold a task');
    }
    return workItem;
  }

  function readNoteFile(relativePath = 'tasks.md', root = 'vault'): Promise<string> {
    return readFile(path.join(directory, root, ...relativePath.split('/')), 'utf8');
  }

  function expectWritten(result: UpdateResult): void {
    assert.deepEqual(result, { kind: 'written' });
  }

  function failureReasonOf(result: UpdateResult): string {
    if (result.kind !== 'failed') {
      assert.fail('expected the update to fail');
    }
    return result.reason;
  }

  // SRC-11
  it('writes tudun block as a quote beneath the body of a task', async () => {
    await writeNote('tasks.md', '- [ ] #tudun Fix it\n    Goal: one.\n- [ ] Next\n');

    expectWritten(await createSource().postUpdate(await firstItem(), askForInformation));

    assert.equal(
      await readNoteFile(),
      [
        '- [ ] #tudun Fix it',
        '    Goal: one.',
        '    > **tudun:** This is not ready to build yet. 1 thing is missing:',
        '    >',
        '    > 1. **Acceptance criteria**: Add it.',
        '    > <!-- /tudun -->',
        '- [ ] Next',
        '',
      ].join('\n'),
    );
  });

  it('writes the block four spaces in from a task that has no body', async () => {
    await writeNote('tasks.md', '  - [ ] #tudun Fix it\n- [ ] Next\n');

    expectWritten(
      await createSource().postUpdate(await firstItem(), {
        state: 'needsInformation',
        text: 'Hello.',
      }),
    );

    assert.equal(
      await readNoteFile(),
      [
        '  - [ ] #tudun Fix it',
        '      > **tudun:** Hello.',
        '      > <!-- /tudun -->',
        '- [ ] Next',
        '',
      ].join('\n'),
    );
  });

  it('writes the block at the end of a note that has no final line ending', async () => {
    await writeNote('tasks.md', '- [ ] #tudun Fix it\n    Goal: one.');

    expectWritten(
      await createSource().postUpdate(await firstItem(), {
        state: 'needsInformation',
        text: 'Hi.',
      }),
    );

    assert.equal(
      await readNoteFile(),
      '- [ ] #tudun Fix it\n    Goal: one.\n    > **tudun:** Hi.\n    > <!-- /tudun -->',
    );
  });

  it('changes no line of the note outside the block', async () => {
    const before = [
      '# Plan',
      '',
      'Some text\twith a tab and trailing spaces   ',
      '- [ ] #tudun Fix it ^abc123',
      '    Goal: one.',
      '',
      '    More.',
      '',
      '- [x] done',
      '```',
      '- [ ] #tudun inside a fence',
      '```',
      '',
    ].join('\n');
    await writeNote('tasks.md', before);

    expectWritten(await createSource().postUpdate(await firstItem(), askForInformation));

    const afterLines = (await readNoteFile()).split('\n');
    const blockLength = question.split('\n').length + 1;
    // The block goes after "    More." which is line 7 of the note.
    assert.deepEqual(
      [...afterLines.slice(0, 7), ...afterLines.slice(7 + blockLength)],
      before.split('\n'),
    );
  });

  it('keeps Windows line endings everywhere in a note that uses them', async () => {
    await writeNote(
      'tasks.md',
      '# Plan\r\n- [ ] #tudun Fix it\r\n    Goal: one.\r\n- [ ] Next\r\n',
    );

    expectWritten(await createSource().postUpdate(await firstItem(), askForInformation));

    const after = await readNoteFile();
    assert.equal(/(?<!\r)\n/.test(after), false);
    assert.match(
      after,
      /\r\n {4}> 1\. \*\*Acceptance criteria\*\*: Add it\.\r\n {4}> <!-- \/tudun -->\r\n- \[ \] Next\r\n$/,
    );
  });

  it('replaces the block of an earlier update and does not stack a second one', async () => {
    await writeNote('tasks.md', '- [ ] #tudun Fix it\n    Goal: one.\n- [ ] Next\n');
    const source = createSource();
    expectWritten(await source.postUpdate(await firstItem(), askForInformation));

    expectWritten(
      await source.postUpdate(await firstItem(), { state: 'needsInformation', text: 'Second.' }),
    );

    assert.equal(
      await readNoteFile(),
      '- [ ] #tudun Fix it\n    Goal: one.\n    > **tudun:** Second.\n    > <!-- /tudun -->\n- [ ] Next\n',
    );
  });

  it('replaces a block when it is the only thing beneath the task', async () => {
    await writeNote(
      'tasks.md',
      '- [ ] #tudun Fix it\n  > **tudun:** First.\n  > more\n- [ ] Next\n',
    );

    expectWritten(
      await createSource().postUpdate(await firstItem(), {
        state: 'needsInformation',
        text: 'Second.',
      }),
    );

    assert.equal(
      await readNoteFile(),
      '- [ ] #tudun Fix it\n  > **tudun:** Second.\n  > <!-- /tudun -->\n- [ ] Next\n',
    );
  });

  // TRI-7: tudun's own writing must not look like an edit by a person.
  it('reads the item back with the same id, body and revision after the update', async () => {
    await writeNote(
      'tasks.md',
      '- [ ] #tudun #bug Fix it [repository:: acme/api]\n    Goal: one.\n',
    );
    const before = await firstItem();

    expectWritten(await createSource().postUpdate(before, askForInformation));
    const after = await firstItem();

    assert.deepEqual(after, before);
    assert.equal(revisionOf(after), revisionOf(before));
  });

  it('leaves no temporary file in the vault', async () => {
    await writeNote('plan/tasks.md', '- [ ] #tudun Fix it\n');

    expectWritten(await createSource().postUpdate(await firstItem(), askForInformation));

    assert.deepEqual(await readdir(path.join(directory, 'vault', 'plan')), ['tasks.md']);
  });

  it('changes nothing for an update that has no text', async () => {
    const note = '- [ ] #tudun Fix it\n    Goal: one.\n';
    await writeNote('tasks.md', note);

    expectWritten(await createSource().postUpdate(await firstItem(), { state: 'ready' }));

    assert.equal(await readNoteFile(), note);
    assert.deepEqual(await readdir(path.join(directory, 'vault')), ['tasks.md']);
  });

  it('fails and leaves the note alone when the task is no longer in it', async () => {
    await writeNote('tasks.md', '- [ ] #tudun Fix it\n');
    const workItem = await firstItem();
    const edited = '- [ ] #tudun Fix it differently\n';
    await writeNote('tasks.md', edited);

    const reason = failureReasonOf(await createSource().postUpdate(workItem, askForInformation));

    assert.match(reason, /no longer in the note/);
    assert.match(reason, /next run/);
    assert.equal(await readNoteFile(), edited);
  });

  // S-3
  it('refuses a note path that leaves the vault and writes nothing outside it', async () => {
    await writeNote('outside.md', '- [ ] #tudun Fix it\n', '.');
    const outsideItem: WorkItem = {
      id: '../outside.md#abcd1234',
      source: 'obsidian',
      title: 'Fix it',
      body: '',
      labels: [],
      comments: [],
    };
    await mkdir(path.join(directory, 'vault'));

    const reason = failureReasonOf(await createSource().postUpdate(outsideItem, askForInformation));

    assert.match(reason, /outside\.md/);
    assert.match(reason, /vault/);
    assert.equal(await readNoteFile('outside.md', '.'), '- [ ] #tudun Fix it\n');
    assert.deepEqual(await readdir(directory), ['outside.md', 'vault']);
  });

  it('refuses a note that is a link to a file outside the vault', async (context) => {
    await writeNote('outside.md', '- [ ] #tudun Fix it\n', '.');
    await mkdir(path.join(directory, 'vault'));
    try {
      await symlink(
        path.join(directory, 'outside.md'),
        path.join(directory, 'vault', 'tasks.md'),
        'file',
      );
    } catch {
      // Creating a symbolic link needs a privilege some Windows accounts lack.
      context.skip('this account cannot create symbolic links');
      return;
    }
    const linkedItem: WorkItem = {
      id: 'tasks.md#abcd1234',
      source: 'obsidian',
      title: 'Fix it',
      body: '',
      labels: [],
      comments: [],
    };

    const reason = failureReasonOf(await createSource().postUpdate(linkedItem, askForInformation));

    assert.match(reason, /outside the vault/);
    assert.equal(await readNoteFile('outside.md', '.'), '- [ ] #tudun Fix it\n');
  });

  it('refuses an item that came from another source', async () => {
    await writeNote('tasks.md', '- [ ] #tudun Fix it\n');
    const workItem = { ...(await firstItem()), source: 'github' };

    const reason = failureReasonOf(await createSource().postUpdate(workItem, askForInformation));

    assert.match(reason, /github/);
    assert.equal(await readNoteFile(), '- [ ] #tudun Fix it\n');
  });

  it('refuses an id that has no note path in it', async () => {
    await writeNote('tasks.md', '- [ ] #tudun Fix it\n');
    const workItem = { ...(await firstItem()), id: 'tasks.md' };

    const reason = failureReasonOf(await createSource().postUpdate(workItem, askForInformation));

    assert.match(reason, /tasks\.md/);
  });

  // S-7
  it('redacts a string shaped like a secret before writing it', async () => {
    await writeNote('tasks.md', '- [ ] #tudun Fix it\n');
    const secret = `ghp_${'x'.repeat(36)}`;

    expectWritten(
      await createSource().postUpdate(await firstItem(), {
        state: 'needsInformation',
        text: `Is the key ${secret} still valid?`,
      }),
    );

    const note = await readNoteFile();
    assert.equal(note.includes(secret), false);
    assert.match(note, /Is the key \[redacted\] still valid\?/);
  });

  it('writes the block of a nested task at the indentation of its own body', async () => {
    await writeNote(
      'tasks.md',
      '- [ ] Plan\n  - [ ] #tudun Nested task\n        deep text\n  - [ ] sibling\n',
    );

    expectWritten(
      await createSource().postUpdate(await firstItem(), {
        state: 'needsInformation',
        text: 'Hi.',
      }),
    );

    assert.equal(
      await readNoteFile(),
      '- [ ] Plan\n  - [ ] #tudun Nested task\n        deep text\n        > **tudun:** Hi.\n        > <!-- /tudun -->\n  - [ ] sibling\n',
    );
  });

  it('keeps exactly one block for a task and one for its nested task however often each is updated', async () => {
    await writeNote(
      'tasks.md',
      '- [ ] #tudun Parent\n    Goal.\n    - [ ] #tudun Child\n        child text\n',
    );
    const source = createSource();

    for (const text of ['First.', 'Second.']) {
      const [parent, child] = await itemsOfNote();
      if (parent === undefined || child === undefined) {
        assert.fail('expected two tasks');
      }
      expectWritten(await source.postUpdate(parent, { state: 'needsInformation', text }));
      expectWritten(await source.postUpdate(child, { state: 'needsInformation', text }));
    }

    assert.equal(
      await readNoteFile(),
      [
        '- [ ] #tudun Parent',
        '    Goal.',
        '    - [ ] #tudun Child',
        '        child text',
        '        > **tudun:** Second.',
        '        > <!-- /tudun -->',
        '    > **tudun:** Second.',
        '    > <!-- /tudun -->',
        '',
      ].join('\n'),
    );
  });

  it('leaves a quote the user wrote directly beneath the block as it was and reads it as body', async () => {
    await writeNote(
      'tasks.md',
      '- [ ] #tudun Fix it\n    Goal: one.\n    > **tudun:** Old.\n    > <!-- /tudun -->\n    > my own quote\n',
    );
    const before = await firstItem();

    expectWritten(await createSource().postUpdate(before, askForInformation));

    const note = await readNoteFile();
    assert.ok(note.includes('\n    > my own quote\n'));
    assert.equal(note.split('**tudun:**').length - 1, 1);
    assert.equal(before.body, 'Goal: one.\n> my own quote');
    assert.deepEqual(await firstItem(), before);
  });

  // SRC-11
  it('removes the block of a task that is now ready and leaves every other line alone', async () => {
    await writeNote(
      'tasks.md',
      '- [ ] #tudun Fix it\r\n    Goal: one.\r\n    > **tudun:** Old.\r\n    > <!-- /tudun -->\r\n- [ ] Next\r\n',
    );

    expectWritten(await createSource().postUpdate(await firstItem(), { state: 'ready' }));

    assert.equal(await readNoteFile(), '- [ ] #tudun Fix it\r\n    Goal: one.\r\n- [ ] Next\r\n');
  });

  it('keeps the block when an update without text is for a state other than ready', async () => {
    const note = '- [ ] #tudun Fix it\n    > **tudun:** Old.\n    > <!-- /tudun -->\n';
    await writeNote('tasks.md', note);

    expectWritten(await createSource().postUpdate(await firstItem(), { state: 'outOfScope' }));

    assert.equal(await readNoteFile(), note);
  });

  it('writes nothing under another task when the note changed between reading and writing', async () => {
    await writeNote('tasks.md', '- [ ] #tudun Same\n    one\n- [ ] #tudun Same\n    two\n');
    const first = await firstItem();
    const changed = '- [x] #tudun Same\n    one\n- [ ] #tudun Same\n    two\n';
    await writeNote('tasks.md', changed);

    const reason = failureReasonOf(await createSource().postUpdate(first, askForInformation));

    assert.match(reason, /changed since tudun read it/);
    assert.match(reason, /next run/);
    assert.equal(await readNoteFile(), changed);
    assert.deepEqual(await readdir(path.join(directory, 'vault')), ['tasks.md']);
  });

  it('writes to the right task when two tasks share a note', async () => {
    await writeNote('tasks.md', '- [ ] #tudun First\n    one\n- [ ] #tudun Second\n    two\n');
    const [, second] = await itemsOfNote();
    if (second === undefined) {
      assert.fail('expected two tasks');
    }

    expectWritten(
      await createSource().postUpdate(second, { state: 'needsInformation', text: 'Hi.' }),
    );

    assert.equal(
      await readNoteFile(),
      '- [ ] #tudun First\n    one\n- [ ] #tudun Second\n    two\n    > **tudun:** Hi.\n    > <!-- /tudun -->\n',
    );
  });
});
