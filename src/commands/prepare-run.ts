import { configurationPath } from '../core/configuration.ts';
import type { Configuration } from '../core/configuration.ts';
import { planRun } from '../core/plan-run.ts';
import type { RunPlan } from '../core/plan-run.ts';
import type { Source, SourceReading } from '../core/work-item.ts';
import { createSources } from '../sources/known-sources.ts';
import { exitCodes } from './command-environment.ts';
import type { CommandEnvironment, ExitCode } from './command-environment.ts';
import { loadConfiguration } from './load-configuration.ts';

export type PreparedRun =
  | {
      readonly kind: 'prepared';
      readonly configuration: Configuration;
      readonly sources: readonly Source[];
      readonly plan: RunPlan;
    }
  /** The problem is already printed. */
  | { readonly kind: 'stopped'; readonly exitCode: ExitCode };

/** What every command that looks at work items does first: check the configuration, then read every source. */
export async function prepareRun(environment: CommandEnvironment): Promise<PreparedRun> {
  const loaded = await loadConfiguration(environment.repositoryDirectory);
  if (loaded.kind === 'missing') {
    environment.printError(
      `There is no ${configurationPath} in ${environment.repositoryDirectory}. Run \`tudun init\` here to create one.`,
    );
    return { kind: 'stopped', exitCode: exitCodes.problemFound };
  }
  if (loaded.kind === 'invalid') {
    loaded.messages.forEach(environment.printError);
    return { kind: 'stopped', exitCode: exitCodes.problemFound };
  }

  const { configuration } = loaded;
  const sources = createSources(configuration.sources, environment);
  if (sources.length === 0) {
    environment.printError(
      `No source is configured, so there is nothing to read. Add one under \`sources\` in ${configurationPath}.`,
    );
    return { kind: 'stopped', exitCode: exitCodes.problemFound };
  }

  const readings = await Promise.all(sources.map(readSource));
  return {
    kind: 'prepared',
    configuration,
    sources,
    plan: planRun(readings, configuration.defaultRepository),
  };
}

/**
 * A source is meant to return its failures as values. If one throws anyway,
 * that is a fault in the source, and it must not take the other sources'
 * work items down with it (SRC-7), so it is reported as unreachable.
 */
async function readSource(source: Source): Promise<SourceReading> {
  try {
    return await source.readWorkItems();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      kind: 'unreachable',
      source: source.name,
      reason: `It failed in a way tudun did not expect (${detail}). Please report this at https://github.com/tunahanaliozturk/tudun/issues.`,
    };
  }
}
