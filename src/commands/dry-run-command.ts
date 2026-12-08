import { configurationPath } from '../core/configuration.ts';
import { planRun } from '../core/plan-run.ts';
import type { RunPlan } from '../core/plan-run.ts';
import { toPrintableLine } from '../core/printable.ts';
import type { Source, SourceReading, WorkItem } from '../core/work-item.ts';
import { createSources } from '../sources/known-sources.ts';
import { exitCodes } from './command-environment.ts';
import type { CommandEnvironment, ExitCode } from './command-environment.ts';
import { loadConfiguration } from './load-configuration.ts';

/** `tudun run --dry-run`: lists what a run would pick up, and writes nothing (ALL-4). */
export async function runDryRunCommand(environment: CommandEnvironment): Promise<ExitCode> {
  const loaded = await loadConfiguration(environment.repositoryDirectory);
  if (loaded.kind === 'missing') {
    environment.printError(
      `There is no ${configurationPath} in ${environment.repositoryDirectory}. Run \`tudun init\` here to create one.`,
    );
    return exitCodes.problemFound;
  }
  if (loaded.kind === 'invalid') {
    loaded.messages.forEach(environment.printError);
    return exitCodes.problemFound;
  }

  const { configuration } = loaded;
  const sources = createSources(configuration.sources, environment);
  if (sources.length === 0) {
    environment.printError(
      `No source is configured, so there is nothing to read. Add one under \`sources\` in ${configurationPath}.`,
    );
    return exitCodes.problemFound;
  }

  const readings = await Promise.all(sources.map(readSource));
  const plan = planRun(readings, configuration.defaultRepository);

  describeDryRun(plan).forEach(environment.print);
  // ALL-3: a source that could not be read is a problem, even when others were read.
  return plan.unreachable.length === 0 ? exitCodes.succeeded : exitCodes.problemFound;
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

/** The report of a dry run, one printable line per element. Text from work items is untrusted (S-1). */
export function describeDryRun(plan: RunPlan): string[] {
  const lines = ['Dry run: nothing was written and nothing was started.', ''];

  lines.push(
    `Would pick up ${countOf(plan.workItems.length, 'work item')}${plan.workItems.length > 0 ? ':' : '.'}`,
  );
  for (const workItem of plan.workItems) {
    lines.push(
      ...describeWorkItem(workItem),
      `    lands in: ${toPrintableLine(workItem.repository)}`,
    );
  }

  if (plan.incomplete.length > 0) {
    lines.push('', `Incomplete, would be left alone (${String(plan.incomplete.length)}):`);
    for (const { workItem, reason } of plan.incomplete) {
      lines.push(...describeWorkItem(workItem), `    ${reason}`);
    }
  }

  if (plan.unreachable.length > 0) {
    lines.push('', `Could not be read (${countOf(plan.unreachable.length, 'source')}):`);
    for (const { source, reason } of plan.unreachable) {
      lines.push(`  ${source}: ${toPrintableLine(reason)}`);
    }
  }

  return lines;
}

function describeWorkItem(workItem: WorkItem): string[] {
  return [
    `  ${workItem.source}  ${toPrintableLine(workItem.id)}`,
    `    ${toPrintableLine(workItem.title)}`,
  ];
}

function countOf(count: number, noun: string): string {
  return `${String(count)} ${noun}${count === 1 ? '' : 's'}`;
}
