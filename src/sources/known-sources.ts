import type { SourcesConfiguration } from '../core/configuration.ts';
import type { Source } from '../core/work-item.ts';
import type { RunCommand } from '../edge/run-command.ts';
import { createGithubSource } from './github/github-source.ts';
import { createObsidianSource } from './obsidian/obsidian-source.ts';

export interface SourceDependencies {
  /** Relative paths in the configuration are resolved against this directory. */
  readonly repositoryDirectory: string;
  readonly runCommand: RunCommand;
}

/**
 * The list of known sources (SRC-9). Adding a source means writing its own
 * module and adding one entry here; nothing else changes.
 */
export function createSources(
  configuration: SourcesConfiguration,
  dependencies: SourceDependencies,
): Source[] {
  const sources: Source[] = [];
  if (configuration.obsidian !== undefined) {
    sources.push(createObsidianSource(configuration.obsidian, dependencies.repositoryDirectory));
  }
  if (configuration.github !== undefined) {
    sources.push(createGithubSource(configuration.github, dependencies.runCommand));
  }
  return sources;
}
