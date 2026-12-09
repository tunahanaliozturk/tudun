import { createHash } from 'node:crypto';

import type { WorkItem } from './work-item.ts';

/**
 * A digest of what a person wrote in a work item: title, body, labels and
 * comments. tudun compares it with the one it stored when it asked for
 * information, to know whether the item changed since (TRI-7). The id, url,
 * source and repository are not part of it, and neither is the order of the
 * labels, which a source may return in any order.
 *
 * The fields go in as a JSON array, so text moved from one field to the next
 * gives a different digest.
 */
export function revisionOf(workItem: WorkItem): string {
  const labels = [...workItem.labels].sort();
  const serialised = JSON.stringify([workItem.title, workItem.body, labels, workItem.comments]);
  return createHash('sha256').update(serialised).digest('hex');
}
