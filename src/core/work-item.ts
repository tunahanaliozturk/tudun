/**
 * One piece of work, in the single shape every part of tudun sees (SRC-3).
 * `title`, `body` and `comments` were written by someone outside tudun and are
 * untrusted text (S-1): they are shown and passed on as data, never acted on.
 */
export interface WorkItem {
  /** Stable within its source, so a later run recognises the same item. */
  readonly id: string;
  /** The name of the source it came from, such as "obsidian" or "github". */
  readonly source: string;
  readonly title: string;
  readonly body: string;
  readonly labels: readonly string[];
  /** What people wrote under the item, oldest first. What tudun itself wrote there is left out. */
  readonly comments: readonly string[];
  readonly url?: string;
  /** Where the work lands. Absent when the item does not name one (SRC-8). */
  readonly repository?: string;
}

/**
 * What one source returned for one run. A source that cannot be reached is an
 * expected outcome (SRC-7, C-23), so it is a value and not an exception.
 */
export type SourceReading =
  | { readonly kind: 'read'; readonly source: string; readonly workItems: readonly WorkItem[] }
  | { readonly kind: 'unreachable'; readonly source: string; readonly reason: string };

/** Where a work item stands after triage, as it is shown at its source. */
export type ItemState = 'needsInformation' | 'ready' | 'outOfScope';

/** What tudun has to say about a work item, written where the item lives (SRC-4). */
export interface ItemUpdate {
  readonly state: ItemState;
  /** Markdown written by tudun. Absent when only the state changes. */
  readonly text?: string;
}

export type UpdateResult =
  { readonly kind: 'written' } | { readonly kind: 'failed'; readonly reason: string };

/** The place work items come from, and where tudun's words about them go back to (SRC-1). */
export interface Source {
  readonly name: string;
  /** Lists only the items the user marked for tudun (SRC-2). Never throws for an unreachable source. */
  readWorkItems(): Promise<SourceReading>;
  /**
   * Writes a comment under the item and shows its state, in the way this
   * source does that (SRC-11, SRC-13). A failure is returned, never thrown.
   */
  postUpdate(workItem: WorkItem, update: ItemUpdate): Promise<UpdateResult>;
}
