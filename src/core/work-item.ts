/**
 * One piece of work, in the single shape every part of tudun sees (SRC-3).
 * `title` and `body` were written by someone outside tudun and are untrusted
 * text (S-1): they are shown and passed on as data, never acted on.
 */
export interface WorkItem {
  /** Stable within its source, so a later run recognises the same item. */
  readonly id: string;
  /** The name of the source it came from, such as "obsidian" or "github". */
  readonly source: string;
  readonly title: string;
  readonly body: string;
  readonly labels: readonly string[];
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

/**
 * The place work items come from. Writing a comment and changing an item's
 * state (SRC-1) join this interface in M2, with the first code that uses them.
 */
export interface Source {
  readonly name: string;
  /** Lists only the items the user marked for tudun (SRC-2). Never throws for an unreachable source. */
  readWorkItems(): Promise<SourceReading>;
}
