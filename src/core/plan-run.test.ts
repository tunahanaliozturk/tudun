import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { planRun } from './plan-run.ts';
import type { SourceReading, WorkItem } from './work-item.ts';

function workItem(overrides: Partial<WorkItem>): WorkItem {
  return {
    id: 'note.md#1',
    source: 'obsidian',
    title: 'Fix it',
    body: '',
    labels: [],
    comments: [],
    ...overrides,
  };
}

function read(source: string, workItems: WorkItem[]): SourceReading {
  return { kind: 'read', source, workItems };
}

describe('planRun', () => {
  it('picks up a work item that names its target repository', () => {
    const readings = [read('obsidian', [workItem({ repository: 'acme/shop' })])];

    const plan = planRun(readings, undefined);

    assert.deepEqual(plan.workItems, [workItem({ repository: 'acme/shop' })]);
    assert.deepEqual(plan.incomplete, []);
  });

  // SRC-8
  it('gives the default repository to a work item that names none', () => {
    const plan = planRun([read('obsidian', [workItem({})])], 'acme/default');

    assert.equal(plan.workItems[0]?.repository, 'acme/default');
  });

  // SRC-8
  it('keeps the repository a work item names over the default', () => {
    const plan = planRun(
      [read('obsidian', [workItem({ repository: 'acme/shop' })])],
      'acme/default',
    );

    assert.equal(plan.workItems[0]?.repository, 'acme/shop');
  });

  // SRC-8
  it('reports a work item with no repository and no default as incomplete', () => {
    const item = workItem({});

    const plan = planRun([read('obsidian', [item])], undefined);

    assert.deepEqual(plan.workItems, []);
    const [incomplete] = plan.incomplete;
    assert.ok(incomplete);
    assert.equal(incomplete.workItem, item);
    assert.match(incomplete.reason, /default_repository/);
  });

  // SRC-14, S-1
  it('reports a work item whose repository is not written owner/name as incomplete', () => {
    const plan = planRun(
      [read('obsidian', [workItem({ repository: '../../evil --force' })])],
      'acme/default',
    );

    assert.deepEqual(plan.workItems, []);
    assert.match(plan.incomplete[0]?.reason ?? '', /owner\/name/);
  });

  // SRC-7
  it('still picks up items from one source when another cannot be reached', () => {
    const readings: SourceReading[] = [
      { kind: 'unreachable', source: 'github', reason: 'gh is not installed' },
      read('obsidian', [workItem({ repository: 'acme/shop' })]),
    ];

    const plan = planRun(readings, undefined);

    assert.equal(plan.workItems.length, 1);
    assert.deepEqual(plan.unreachable, [{ source: 'github', reason: 'gh is not installed' }]);
  });
});
