import { lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, posix, relative, resolve, sep } from 'node:path';

import { asRecord } from '../core/as-record.ts';
import { defaultStandardsPaths, type StandardsPaths } from '../core/configuration.ts';

export interface InitializationRequest {
  readonly repositoryDirectory: string;
  readonly standards: StandardsPaths;
  /** When true nothing is written and no directory is made (ALL-4). */
  readonly dryRun: boolean;
}

/** What happened to one file. `path` is relative to the repository, with forward slashes. */
export type FileOutcome =
  | { readonly kind: 'created'; readonly path: string }
  | { readonly kind: 'wouldCreate'; readonly path: string }
  | { readonly kind: 'leftAlone'; readonly path: string }
  | { readonly kind: 'failed'; readonly path: string; readonly reason: string };

interface Target {
  readonly path: string;
  readonly template: string;
  /** The index names the other documents, so it must name them where they really are (STD-2). */
  readonly namesStandardsPaths?: true;
}

// From src/setup/ and from the built dist/setup/ the package root is two levels up,
// so this one URL finds the templates in both places.
const templatesDirectory = new URL('../../templates/', import.meta.url);

/**
 * Writes the standards skeleton (STD-1) into a repository. A file that exists is
 * never touched (STD-5). Outcomes come back in the order of the STD-1 list.
 */
export async function initializeRepository(request: InitializationRequest): Promise<FileOutcome[]> {
  const outcomes: FileOutcome[] = [];
  for (const target of targetsFor(request.standards)) {
    outcomes.push(await initializeFile(request, target));
  }
  return outcomes;
}

function targetsFor(standards: StandardsPaths): Target[] {
  return [
    { path: standards.index, template: 'AGENTS.md', namesStandardsPaths: true },
    { path: standards.architecture, template: 'architecture.md' },
    { path: posix.join(standards.decisions, 'README.md'), template: 'adr-readme.md' },
    { path: posix.join(standards.decisions, 'template.md'), template: 'adr-template.md' },
    { path: standards.code, template: 'code.md' },
    { path: standards.security, template: 'security.md' },
    { path: standards.quality, template: 'quality.md' },
    { path: '.tudun/config.yml', template: 'config.yml' },
    { path: '.tudun/ticket-template.md', template: 'ticket-template.md' },
    { path: '.tudun/skills/README.md', template: 'skills-readme.md' },
  ];
}

async function initializeFile(
  request: InitializationRequest,
  target: Target,
): Promise<FileOutcome> {
  const root = resolve(request.repositoryDirectory);
  const absolutePath = resolve(root, target.path);
  const insidePath = relative(root, absolutePath);
  const reportedPath = target.path.replaceAll('\\', '/');

  // S-3: the path comes from configuration, but fail closed anyway.
  if (insidePath === '' || insidePath.startsWith('..') || isAbsolute(insidePath)) {
    return {
      kind: 'failed',
      path: reportedPath,
      reason: `Cannot create ${reportedPath}: it is outside the repository directory. Change the standards path in .tudun/config.yml to one inside the repository.`,
    };
  }
  const path = insidePath.split(sep).join('/');

  // S-3: a directory on the way may be a link that leads out of the repository.
  if (!(await staysInsideWhenLinksAreFollowed(root, absolutePath))) {
    return {
      kind: 'failed',
      path,
      reason: `Cannot create ${path}: a link on the way leads outside the repository directory, or the path cannot be checked. Remove the link or change the standards path in .tudun/config.yml.`,
    };
  }

  if (request.dryRun) {
    return describeWhatWouldHappen(absolutePath, path);
  }
  return createFile(request.standards, target, absolutePath, path);
}

/**
 * Follows the links of the nearest directory that already exists above the
 * target, and checks that it is still inside the repository. Anything that
 * cannot be checked counts as outside (fail closed).
 */
async function staysInsideWhenLinksAreFollowed(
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

async function describeWhatWouldHappen(absolutePath: string, path: string): Promise<FileOutcome> {
  try {
    await lstat(absolutePath);
    return { kind: 'leftAlone', path };
  } catch (error) {
    if (errorCode(error) === 'ENOENT') {
      return { kind: 'wouldCreate', path };
    }
    return failed(path, error);
  }
}

async function createFile(
  standards: StandardsPaths,
  target: Target,
  absolutePath: string,
  path: string,
): Promise<FileOutcome> {
  let content: string;
  try {
    content = await readTemplate(target, standards);
  } catch (error) {
    return failed(path, error);
  }

  try {
    await mkdir(dirname(absolutePath), { recursive: true });
  } catch (error) {
    return failed(path, error);
  }

  try {
    // The exclusive flag keeps a file that appeared since the last look from being overwritten.
    await writeFile(absolutePath, content, { flag: 'wx' });
    return { kind: 'created', path };
  } catch (error) {
    if (errorCode(error) === 'EEXIST') {
      return { kind: 'leftAlone', path };
    }
    return failed(path, error);
  }
}

async function readTemplate(target: Target, standards: StandardsPaths): Promise<string> {
  const text = await readFile(new URL(target.template, templatesDirectory), 'utf8');
  return target.namesStandardsPaths === true ? withConfiguredPaths(text, standards) : text;
}

/** Replaces each default path in the text by the configured one, in a single pass so a result is never replaced again. */
function withConfiguredPaths(text: string, standards: StandardsPaths): string {
  const configuredByDefault = new Map<string, string>([
    [defaultStandardsPaths.index, standards.index],
    [defaultStandardsPaths.architecture, standards.architecture],
    [defaultStandardsPaths.decisions, standards.decisions],
    [defaultStandardsPaths.code, standards.code],
    [defaultStandardsPaths.security, standards.security],
    [defaultStandardsPaths.quality, standards.quality],
  ]);
  const defaults = [...configuredByDefault.keys()]
    .sort((first, second) => second.length - first.length)
    .map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return text.replace(
    new RegExp(defaults.join('|'), 'g'),
    (found) => configuredByDefault.get(found) ?? found,
  );
}

function failed(path: string, error: unknown): FileOutcome {
  const code = errorCode(error) ?? 'unknown error';
  return {
    kind: 'failed',
    path,
    reason: `Cannot create ${path}: the system reported ${code}. Check that the path can be written, then run tudun init again.`,
  };
}

function errorCode(error: unknown): string | undefined {
  const code = asRecord(error)?.code;
  return typeof code === 'string' ? code : undefined;
}
