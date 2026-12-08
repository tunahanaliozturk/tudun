import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import type { ObsidianConfiguration } from '../../core/configuration.ts';
import type { Source, SourceReading, WorkItem } from '../../core/work-item.ts';
import { parseTasks, type ObsidianTask } from './parse-tasks.ts';

type Attempt<Value> =
  | { readonly kind: 'done'; readonly value: Value }
  | { readonly kind: 'failed'; readonly reason: string };

interface Vault {
  readonly directory: string;
  /** Vault-relative note paths with forward slashes, sorted. */
  readonly notePaths: readonly string[];
  readonly tag: string;
  readonly readNote: (notePath: string) => Promise<Attempt<string>>;
}

/** Reads the tagged tasks of an Obsidian vault as work items (SRC-2, SRC-3, SRC-10). */
export function createObsidianSource(
  configuration: ObsidianConfiguration,
  baseDirectory: string,
): Source {
  return {
    name: 'obsidian',
    readWorkItems: () => readVault(configuration, baseDirectory),
  };
}

async function readVault(
  configuration: ObsidianConfiguration,
  baseDirectory: string,
): Promise<SourceReading> {
  const directory = path.resolve(baseDirectory, configuration.vault);
  const listing = await listNotePaths(directory, '');
  if (listing.kind === 'failed') {
    // SRC-7: an unreachable vault is reported, not thrown.
    return unreachable(
      `Cannot read the Obsidian vault at ${directory}: ${listing.reason}. Check sources.obsidian.vault in .tudun/config.yml.`,
    );
  }

  const vault: Vault = {
    directory,
    notePaths: listing.value.toSorted(),
    tag: configuration.tag,
    readNote: createCachedNoteReader(directory),
  };
  const workItems: WorkItem[] = [];
  for (const notePath of vault.notePaths) {
    const fromNote = await readWorkItemsFromNote(vault, notePath);
    if (fromNote.kind === 'failed') {
      // C-22: a note that cannot be read is never skipped silently.
      return unreachable(fromNote.reason);
    }
    workItems.push(...fromNote.value);
  }
  return { kind: 'read', source: 'obsidian', workItems };
}

function unreachable(reason: string): SourceReading {
  return { kind: 'unreachable', source: 'obsidian', reason };
}

/** Lists `.md` files below a directory. Does not enter hidden folders or follow symbolic links. */
async function listNotePaths(
  vaultDirectory: string,
  relativeDirectory: string,
): Promise<Attempt<string[]>> {
  let entries;
  try {
    entries = await readdir(path.join(vaultDirectory, relativeDirectory), { withFileTypes: true });
  } catch (error) {
    return { kind: 'failed', reason: describeError(error) };
  }

  const notePaths: string[] = [];
  for (const entry of entries) {
    const relativePath =
      relativeDirectory === '' ? entry.name : `${relativeDirectory}/${entry.name}`;
    if (entry.isFile() && entry.name.endsWith('.md')) {
      notePaths.push(relativePath);
    } else if (entry.isDirectory() && !entry.name.startsWith('.')) {
      const nested = await listNotePaths(vaultDirectory, relativePath);
      if (nested.kind === 'failed') {
        return nested;
      }
      notePaths.push(...nested.value);
    }
  }
  return { kind: 'done', value: notePaths };
}

function createCachedNoteReader(vaultDirectory: string): Vault['readNote'] {
  const cache = new Map<string, string>();
  return async (notePath) => {
    const cached = cache.get(notePath);
    if (cached !== undefined) {
      return { kind: 'done', value: cached };
    }
    try {
      const text = await readFile(path.join(vaultDirectory, ...notePath.split('/')), 'utf8');
      cache.set(notePath, text);
      return { kind: 'done', value: text };
    } catch (error) {
      return {
        kind: 'failed',
        reason: `Cannot read the note ${notePath} in the Obsidian vault at ${vaultDirectory}: ${describeError(error)}. Check that tudun may read the file.`,
      };
    }
  };
}

async function readWorkItemsFromNote(vault: Vault, notePath: string): Promise<Attempt<WorkItem[]>> {
  const note = await vault.readNote(notePath);
  if (note.kind === 'failed') {
    return note;
  }

  const workItems: WorkItem[] = [];
  const idCounts = new Map<string, number>();
  for (const task of parseTasks(note.value, vault.tag)) {
    const body = await bodyOfTask(vault, task);
    if (body.kind === 'failed') {
      return body;
    }
    const id = uniqueId(taskId(notePath, task), idCounts);
    workItems.push({
      id,
      source: 'obsidian',
      title: task.title,
      body: body.value,
      labels: task.labels,
      ...(task.repository === undefined ? {} : { repository: task.repository }),
    });
  }
  return { kind: 'done', value: workItems };
}

// The id is built from the block id or the title, never the line number: line
// numbers shift whenever the note is edited, and a changed id would make the
// next run start the same task again (SRC-5).
function taskId(notePath: string, task: ObsidianTask): string {
  if (task.blockId !== undefined) {
    return `${notePath}#^${task.blockId}`;
  }
  const titleHash = createHash('sha256').update(task.title).digest('hex').slice(0, 8);
  return `${notePath}#${titleHash}`;
}

function uniqueId(id: string, idCounts: Map<string, number>): string {
  const count = (idCounts.get(id) ?? 0) + 1;
  idCounts.set(id, count);
  return count === 1 ? id : `${id}-${String(count)}`;
}

async function bodyOfTask(vault: Vault, task: ObsidianTask): Promise<Attempt<string>> {
  if (task.body !== '' || task.linkedNote === undefined) {
    return { kind: 'done', value: task.body };
  }
  const linkedPath = findLinkedNote(vault.notePaths, task.linkedNote);
  if (linkedPath === undefined) {
    return { kind: 'done', value: '' };
  }
  const linked = await vault.readNote(linkedPath);
  if (linked.kind === 'failed') {
    return linked;
  }
  return { kind: 'done', value: linked.value.replaceAll('\r\n', '\n').trim() };
}

/**
 * Resolves a wikilink the way Obsidian does: by note name, or by path when the
 * link contains a slash, ignoring case. Only paths from the vault listing can be
 * returned, so a link such as `../secret` can never reach outside the vault (S-3).
 */
function findLinkedNote(notePaths: readonly string[], target: string): string | undefined {
  const wanted = target.replace(/\.md$/i, '').toLowerCase();
  const matchesPath = target.includes('/');
  return notePaths.find((notePath) => {
    const withoutExtension = notePath.slice(0, -'.md'.length).toLowerCase();
    return matchesPath ? withoutExtension === wanted : withoutExtension.split('/').pop() === wanted;
  });
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
