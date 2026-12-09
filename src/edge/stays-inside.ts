import { realpath } from 'node:fs/promises';
import { dirname, isAbsolute, relative } from 'node:path';

import { asRecord } from '../core/as-record.ts';

/**
 * Follows the links of the nearest directory that already exists above the
 * target, and checks that it is still inside the root. Anything that
 * cannot be checked counts as outside (fail closed).
 */
export async function staysInsideWhenLinksAreFollowed(
  root: string,
  absolutePath: string,
): Promise<boolean> {
  try {
    const realRoot = await realpath(root);
    let directory = dirname(absolutePath);
    for (;;) {
      try {
        const realDirectory = await realpath(directory);
        const fromRoot = relative(realRoot, realDirectory);
        return !fromRoot.startsWith('..') && !isAbsolute(fromRoot);
      } catch (error) {
        if (errorCode(error) !== 'ENOENT' || directory === dirname(directory)) {
          return false;
        }
        // This directory does not exist yet, so tudun would create it. Look one level up.
        directory = dirname(directory);
      }
    }
  } catch {
    // The repository directory itself cannot be resolved, so nothing about the target can be checked.
    return false;
  }
}

/** The code Node puts on a file system error, such as "ENOENT". */
export function errorCode(error: unknown): string | undefined {
  const code = asRecord(error)?.code;
  return typeof code === 'string' ? code : undefined;
}
