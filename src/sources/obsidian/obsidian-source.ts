import { createHash, randomBytes } from 'node:crypto';
import { readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { asRecord } from '../../core/as-record.ts';
import type { ObsidianConfiguration } from '../../core/configuration.ts';
import { redactSecrets } from '../../core/secrets.ts';
import type {
  ItemUpdate,
  Source,
  SourceReading,
  UpdateResult,
  WorkItem,
} from '../../core/work-item.ts';
import { parseTasks, type ObsidianTask } from './parse-tasks.ts';
import { removeTudunBlock, replaceTudunBlock } from './tudun-block.ts';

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

/**
 * Reads the tagged tasks of an Obsidian vault as work items and writes tudun's
 * words back beneath them (SRC-2, SRC-3, SRC-10, SRC-11).
 */
export function createObsidianSource(
  configuration: ObsidianConfiguration,
  baseDirectory: string,
): Source {
  return {
    name: 'obsidian',
    readWorkItems: () => readVault(configuration, baseDirectory),
    postUpdate: (workItem, update) => writeUpdate(configuration, baseDirectory, workItem, update),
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
  for (const { id, task } of identifyTasks(notePath, note.value, vault.tag)) {
    const body = await bodyOfTask(vault, task);
    if (body.kind === 'failed') {
      return body;
    }
    workItems.push({
      id,
      source: 'obsidian',
      title: task.title,
      body: body.value,
      labels: task.labels,
      // A person answers tudun by editing the task's text, so there are no comments.
      comments: [],
      ...(task.repository === undefined ? {} : { repository: task.repository }),
    });
  }
  return { kind: 'done', value: workItems };
}

interface IdentifiedTask {
  readonly id: string;
  readonly task: ObsidianTask;
}

/**
 * The one place a task gets its id. Reading and writing both use it, so the
 * task tudun writes under is the task it read (SRC-15).
 */
function identifyTasks(notePath: string, noteText: string, tag: string): IdentifiedTask[] {
  const idCounts = new Map<string, number>();
  return parseTasks(noteText, tag).map((task) => ({
    id: uniqueId(taskId(notePath, task), idCounts),
    task,
  }));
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

async function writeUpdate(
  configuration: ObsidianConfiguration,
  baseDirectory: string,
  workItem: WorkItem,
  update: ItemUpdate,
): Promise<UpdateResult> {
  const words = update.text !== undefined && update.text.trim() !== '' ? update.text : undefined;
  // A state with no words has nowhere to show in a note: a note has no labels
  // and no status, only text. There is nothing to write, and that is not a
  // failure. The one exception is `ready`: a question left under a task that no
  // longer needs an answer would be misleading, so that block is taken out.
  if (words === undefined && update.state !== 'ready') {
    return { kind: 'written' };
  }
  if (workItem.source !== 'obsidian') {
    return failed(
      `The work item ${workItem.id} came from "${workItem.source}", not from Obsidian. tudun writes only where an item came from, so it wrote nothing.`,
    );
  }
  const notePath = notePathOf(workItem.id);
  if (notePath === undefined) {
    return failed(
      `The work item id ${workItem.id} has no note path in it (expected "path/to/note.md#...") so tudun cannot tell which note to write to. Nothing was written.`,
    );
  }
  const vaultDirectory = path.resolve(baseDirectory, configuration.vault);
  const note = await resolveNoteInVault(vaultDirectory, notePath);
  if (note.kind === 'failed') {
    return note;
  }

  const text = await readNoteForWriting(note.value, notePath);
  if (text.kind === 'failed') {
    return text;
  }
  const found = identifyTasks(notePath, text.value, configuration.tag).find(
    (candidate) => candidate.id === workItem.id,
  );
  if (found === undefined) {
    return failed(
      `The task ${workItem.id} is no longer in the note ${notePath}, so tudun wrote nothing. It will look again on its next run.`,
    );
  }

  if (words === undefined && found.task.tudunBlock === undefined) {
    return { kind: 'written' };
  }

  // The note may have been edited since tudun read it. Ids can shift when a
  // task is checked off, so an id that still matches may now be another task.
  const unchanged = await isUnchangedSinceReading(
    vaultDirectory,
    configuration.tag,
    found.task,
    workItem,
  );
  if (unchanged.kind === 'failed') {
    return unchanged;
  }
  if (!unchanged.value) {
    return failed(
      `The task ${workItem.id} in the note ${notePath} changed since tudun read it, so tudun wrote nothing. It will look at the task again on its next run.`,
    );
  }

  const newText =
    words === undefined
      ? removeTudunBlock(text.value, found.task)
      : replaceTudunBlock(text.value, found.task, redactSecrets(words));
  return replaceNoteFile(note.value, newText);
}

/** Whether the task in the note still has the title and body tudun read, worked out the way reading does. */
async function isUnchangedSinceReading(
  vaultDirectory: string,
  tag: string,
  task: ObsidianTask,
  workItem: WorkItem,
): Promise<Attempt<boolean>> {
  const body = await currentBodyOfTask(vaultDirectory, tag, task);
  if (body.kind === 'failed') {
    return body;
  }
  return { kind: 'done', value: task.title === workItem.title && body.value === workItem.body };
}

/** Lists the vault only when the body comes from a linked note, which needs the list to be found. */
async function currentBodyOfTask(
  vaultDirectory: string,
  tag: string,
  task: ObsidianTask,
): Promise<Attempt<string>> {
  if (task.body !== '' || task.linkedNote === undefined) {
    return { kind: 'done', value: task.body };
  }
  const listing = await listNotePaths(vaultDirectory, '');
  if (listing.kind === 'failed') {
    return {
      kind: 'failed',
      reason: `Cannot read the Obsidian vault at ${vaultDirectory}: ${listing.reason}. tudun wrote nothing and will look again on its next run.`,
    };
  }
  return bodyOfTask(
    {
      directory: vaultDirectory,
      notePaths: listing.value.toSorted(),
      tag,
      readNote: createCachedNoteReader(vaultDirectory),
    },
    task,
  );
}

function failed(reason: string): UpdateResult {
  return { kind: 'failed', reason };
}

/** The part of an id before its last `#`, which is the note's path in the vault. */
function notePathOf(id: string): string | undefined {
  const separator = id.lastIndexOf('#');
  return separator <= 0 ? undefined : id.slice(0, separator);
}

/**
 * Finds the note to write and proves it is inside the vault (S-3): once by its
 * path, and once after following links, so a link inside the vault that leads
 * outside is refused too. Returns the real path of the note.
 */
async function resolveNoteInVault(
  vaultDirectory: string,
  notePath: string,
): Promise<Attempt<string>> {
  const refusal = `The note path ${notePath} is not a note inside the Obsidian vault at ${vaultDirectory}, so tudun wrote nothing.`;
  const segments = notePath.split('/');
  // The same notes that reading lists: Markdown files outside hidden folders.
  // This also rules out `..` and an empty segment, which an absolute path leaves.
  if (
    !notePath.endsWith('.md') ||
    segments.some((segment) => segment.startsWith('.') || segment === '')
  ) {
    return { kind: 'failed', reason: refusal };
  }
  const lexicalPath = path.resolve(vaultDirectory, ...segments);
  if (!isInside(vaultDirectory, lexicalPath)) {
    return { kind: 'failed', reason: refusal };
  }

  try {
    const [realVault, realNote] = await Promise.all([
      realpath(vaultDirectory),
      realpath(lexicalPath),
    ]);
    return isInside(realVault, realNote)
      ? { kind: 'done', value: realNote }
      : { kind: 'failed', reason: `${refusal} It leads outside the vault by a link.` };
  } catch (error) {
    return {
      kind: 'failed',
      reason: `Cannot find the note ${notePath} in the Obsidian vault at ${vaultDirectory}: ${describeSystemError(error)}. tudun wrote nothing and will look again on its next run.`,
    };
  }
}

function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

/** Reads the note again, and only when it is valid UTF-8, so writing it back cannot change a byte it did not mean to. */
async function readNoteForWriting(realNote: string, notePath: string): Promise<Attempt<string>> {
  try {
    const bytes = await readFile(realNote);
    // `ignoreBOM` keeps a leading byte order mark in the text, so it is written back.
    return {
      kind: 'done',
      value: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes),
    };
  } catch (error) {
    return {
      kind: 'failed',
      reason: `Cannot read the note ${notePath} to write to it: ${describeSystemError(error)}. tudun wrote nothing. Check that the note is UTF-8 text and that tudun may read it.`,
    };
  }
}

/**
 * Writes the whole new text next to the note and renames it over the note, so
 * the note is either as it was or complete, never half written. Note that a
 * change made in the note between the read and the rename is lost.
 */
async function replaceNoteFile(realNote: string, newText: string): Promise<UpdateResult> {
  const temporaryFile = path.join(
    path.dirname(realNote),
    `.tudun-${randomBytes(8).toString('hex')}.tmp`,
  );
  try {
    const { mode } = await stat(realNote);
    // The `wx` flag fails if the file exists, so tudun never writes over a file it did not create.
    await writeFile(temporaryFile, newText, { flag: 'wx', mode: mode & 0o777 });
    await rename(temporaryFile, realNote);
    return { kind: 'written' };
  } catch (error) {
    const leftover = await removeTemporaryFile(temporaryFile);
    return failed(
      `Cannot write the note ${realNote}: ${describeSystemError(error)}. The note is unchanged.${leftover} Check that tudun may write in that folder and that no other program holds the note open.`,
    );
  }
}

async function removeTemporaryFile(temporaryFile: string): Promise<string> {
  try {
    await rm(temporaryFile, { force: true });
    return '';
  } catch (error) {
    return ` The temporary file ${temporaryFile} could not be removed (${describeSystemError(error)}); delete it by hand.`;
  }
}

/** The system error code (`EACCES`) when there is one, which says more than its message. */
function describeSystemError(error: unknown): string {
  const code = asRecord(error)?.code;
  return typeof code === 'string' ? code : describeError(error);
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
