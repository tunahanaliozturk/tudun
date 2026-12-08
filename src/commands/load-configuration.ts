import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { configurationPath } from '../core/configuration.ts';
import type { Configuration } from '../core/configuration.ts';
import { toPrintableLine } from '../core/printable.ts';
import { readConfiguration } from '../core/read-configuration.ts';

export type LoadedConfiguration =
  | { readonly kind: 'loaded'; readonly configuration: Configuration }
  | { readonly kind: 'missing' }
  /** Each line is ready to print and names the file, the line and what to do (STD-8). */
  | { readonly kind: 'invalid'; readonly messages: readonly string[] };

/** Reads and checks `.tudun/config.yml` in the repository. Every command does this before anything else (STD-8). */
export async function loadConfiguration(repositoryDirectory: string): Promise<LoadedConfiguration> {
  let yamlText: string;
  try {
    yamlText = await readFile(join(repositoryDirectory, configurationPath), 'utf8');
  } catch (error) {
    if (isSystemError(error) && error.code === 'ENOENT') {
      return { kind: 'missing' };
    }
    const code = isSystemError(error) ? error.code : 'unknown error';
    return {
      kind: 'invalid',
      messages: [
        `Cannot read ${configurationPath} (${code ?? 'unknown error'}). Check that it is a readable file.`,
      ],
    };
  }

  const result = readConfiguration(yamlText);
  if (result.kind === 'valid') {
    return { kind: 'loaded', configuration: result.configuration };
  }
  return {
    kind: 'invalid',
    // A message can repeat a key or a value from the file, so it is made safe to print.
    messages: result.problems.map((problem) =>
      problem.line === undefined
        ? `${configurationPath}: ${toPrintableLine(problem.message)}`
        : `${configurationPath}: line ${String(problem.line)}: ${toPrintableLine(problem.message)}`,
    ),
  };
}

function isSystemError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error;
}
