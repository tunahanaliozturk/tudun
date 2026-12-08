import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import type { SourceReading, WorkItem } from '../../core/work-item.ts';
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
