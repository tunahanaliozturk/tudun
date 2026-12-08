import { isRepositoryName } from './repository-name.ts';
import type { SourceReading, WorkItem } from './work-item.ts';

/** A work item with everything a run needs: it is known where the work lands. */
export interface ReadyWorkItem extends WorkItem {
  readonly repository: string;
}

export interface IncompleteWorkItem {
  readonly workItem: WorkItem;
  /** What is missing and how to add it. */
  readonly reason: string;
}

export interface UnreachableSource {
  readonly source: string;
  readonly reason: string;
}

/** What one run would do with everything the sources returned. */
export interface RunPlan {
  readonly workItems: readonly ReadyWorkItem[];
  readonly incomplete: readonly IncompleteWorkItem[];
  readonly unreachable: readonly UnreachableSource[];
}

const missingRepositoryReason =
  'It names no target repository. Name one on the work item, or set `default_repository` in .tudun/config.yml.';

const malformedRepositoryReason =
  'Its target repository is not written owner/name. Correct it on the work item, for example `acme/shop`.';

/**
 * Sorts what the sources returned into what would be picked up, what is
 * incomplete and which sources could not be read. An unreachable source does
 * not hide the others (SRC-7), and a work item with no target repository is
 * reported, never guessed (SRC-8).
 */
export function planRun(
  readings: readonly SourceReading[],
  defaultRepository: string | undefined,
): RunPlan {
  const workItems: ReadyWorkItem[] = [];
  const incomplete: IncompleteWorkItem[] = [];
  const unreachable: UnreachableSource[] = [];

  for (const reading of readings) {
    if (reading.kind === 'unreachable') {
      unreachable.push({ source: reading.source, reason: reading.reason });
      continue;
    }
    for (const workItem of reading.workItems) {
      const repository = workItem.repository ?? defaultRepository;
      if (repository === undefined) {
        incomplete.push({ workItem, reason: missingRepositoryReason });
      } else if (!isRepositoryName(repository)) {
        incomplete.push({ workItem, reason: malformedRepositoryReason });
      } else {
        workItems.push({ ...workItem, repository });
      }
    }
  }

  return { workItems, incomplete, unreachable };
}
