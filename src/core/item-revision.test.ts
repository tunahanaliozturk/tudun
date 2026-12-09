import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { revisionOf } from './item-revision.ts';
import type { WorkItem } from './work-item.ts';

function workItem(overrides: Partial<WorkItem> = {}): WorkItem {
  return {
    id: 'acme/shop#12',
    source: 'github',
    title: 'Fix the login redirect',
    body: 'Goal: land on the page the user asked for.',
    labels: ['bug', 'tudun'],
    comments: ['Which page?', 'The orders page.'],
    url: 'https://github.com/acme/shop/issues/12',
    repository: 'acme/shop',
    ...overrides,
  };
}

// TRI-7
describe('revisionOf', () => {
  it('gives a sha256 hex digest', () => {
    assert.match(revisionOf(workItem()), /^[0-9a-f]{64}$/);
  });

  it('gives the same digest for equal work items', () => {
    assert.equal(revisionOf(workItem()), revisionOf(workItem()));
  });

  it('changes when the title changes', () => {
    assert.notEqual(
      revisionOf(workItem()),
      revisionOf(workItem({ title: 'Fix the logout redirect' })),
    );
  });

  it('changes when the body changes', () => {
    assert.notEqual(
      revisionOf(workItem()),
      revisionOf(workItem({ body: 'Goal: something else.' })),
    );
  });

  it('changes when a label is added', () => {
    assert.notEqual(
      revisionOf(workItem()),
      revisionOf(workItem({ labels: ['bug', 'tudun', 'security'] })),
    );
  });

  it('changes when a comment is added', () => {
    assert.notEqual(
      revisionOf(workItem()),
      revisionOf(workItem({ comments: ['Which page?', 'The orders page.', 'Thanks.'] })),
    );
  });

  it('changes when a comment is edited', () => {
    assert.notEqual(
      revisionOf(workItem()),
      revisionOf(workItem({ comments: ['Which page?', 'The cart page.'] })),
    );
  });

  it('gives the same digest when the labels come in another order', () => {
    assert.equal(
      revisionOf(workItem({ labels: ['bug', 'tudun'] })),
      revisionOf(workItem({ labels: ['tudun', 'bug'] })),
    );
  });

  it('leaves the labels of the work item in the order it was given them', () => {
    const labels = ['tudun', 'bug'];

    revisionOf(workItem({ labels }));

    assert.deepEqual(labels, ['tudun', 'bug']);
  });

  it('changes when text moves from the title to the body', () => {
    const before = workItem({ title: 'ab', body: 'c' });
    const after = workItem({ title: 'a', body: 'bc' });

    assert.notEqual(revisionOf(before), revisionOf(after));
  });

  it('changes when text moves from the last comment to the one before it', () => {
    const before = workItem({ comments: ['a', 'bc'] });
    const after = workItem({ comments: ['ab', 'c'] });

    assert.notEqual(revisionOf(before), revisionOf(after));
  });

  it('does not change when only the id, url, source or repository change', () => {
    const moved = workItem({
      id: 'other/repo#99',
      url: 'https://example.test/other',
      source: 'obsidian',
      repository: 'other/repo',
    });

    assert.equal(revisionOf(workItem()), revisionOf(moved));
  });
});
