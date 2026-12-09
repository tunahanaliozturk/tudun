import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { asRecord } from '../core/as-record.ts';
import { stateDirectory } from '../core/configuration.ts';
import type { RememberedVerdict, TriageMemory } from '../core/triage.ts';
import type { Verdict } from '../core/triage-verdict.ts';
import type { UpdateResult } from '../core/work-item.ts';
import { errorCode, staysInsideWhenLinksAreFollowed } from './stays-inside.ts';

const memoryFile = 'triage.json';
export const triageMemoryPath = `${stateDirectory}/${memoryFile}`;

const verdictKinds: readonly Verdict['kind'][] = ['ready', 'needsInformation', 'outOfScope'];

export type TriageMemoryReading =
  | { readonly kind: 'read'; readonly memory: Map<string, RememberedVerdict> }
  | { readonly kind: 'unreadable'; readonly reason: string };

/** Reads what earlier runs remembered. A repository that was never triaged has an empty memory. */
export async function readTriageMemory(repositoryDirectory: string): Promise<TriageMemoryReading> {
  let text: string;
  try {
    text = await readFile(join(repositoryDirectory, stateDirectory, memoryFile), 'utf8');
  } catch (error) {
    if (errorCode(error) === 'ENOENT') {
      return { kind: 'read', memory: new Map() };
    }
    return unreadable(`the system reported ${errorCode(error) ?? 'an unknown error'}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return unreadable('it is not JSON');
  }
  const record = asRecord(parsed);
  if (record === undefined) {
    return unreadable('it is not a JSON object');
  }

  const memory = new Map<string, RememberedVerdict>();
  for (const [key, value] of Object.entries(record)) {
    const remembered = readRemembered(value);
    if (remembered === undefined) {
      return unreadable('an entry in it has an unexpected shape');
    }
    memory.set(key, remembered);
  }
  return { kind: 'read', memory };
}

/**
 * Writes the memory whole, through a temporary file, so that a run that is
 * stopped half-way leaves the old memory and not half of the new one.
 */
export async function writeTriageMemory(
  repositoryDirectory: string,
  memory: TriageMemory,
): Promise<UpdateResult> {
  const directory = join(repositoryDirectory, stateDirectory);
  const target = join(directory, memoryFile);
  // S-3: a link planted at .tudun/state must not send the write outside the repository.
  if (!(await staysInsideWhenLinksAreFollowed(repositoryDirectory, target))) {
    return {
      kind: 'failed',
      reason: `${stateDirectory} leads outside the repository, so tudun did not write there. Remove the link.`,
    };
  }

  const temporary = join(directory, `.${memoryFile}.tmp`);
  try {
    await mkdir(directory, { recursive: true });
    // The memory belongs to this checkout and is not for committing.
    await writeFile(join(directory, '.gitignore'), '*\n');
    await writeFile(temporary, `${JSON.stringify(Object.fromEntries(memory), undefined, 2)}\n`);
    await rename(temporary, target);
    return { kind: 'written' };
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    return {
      kind: 'failed',
      reason: `Cannot write ${triageMemoryPath}: the system reported ${errorCode(error) ?? 'an unknown error'}. Until it can be written, tudun may ask a question a second time.`,
    };
  }
}

function readRemembered(value: unknown): RememberedVerdict | undefined {
  const record = asRecord(value);
  const revision = record?.revision;
  const verdict = verdictKinds.find((kind) => kind === record?.verdict);
  return typeof revision === 'string' && verdict !== undefined ? { revision, verdict } : undefined;
}

function unreadable(detail: string): TriageMemoryReading {
  return {
    kind: 'unreadable',
    reason: `Cannot read ${triageMemoryPath}: ${detail}. Nothing was triaged, so that no question is asked twice. Repair or delete the file; after deleting it tudun asks open questions once more.`,
  };
}
