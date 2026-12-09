import type { RunPlan } from '../core/plan-run.ts';
import { toPrintableLine } from '../core/printable.ts';
import type { WorkItem } from '../core/work-item.ts';
import { exitCodes } from './command-environment.ts';
import type { CommandEnvironment, ExitCode } from './command-environment.ts';
import { prepareRun } from './prepare-run.ts';

/** `tudun run --dry-run`: lists what a run would pick up, and writes nothing (ALL-4). */
export async function runDryRunCommand(environment: CommandEnvironment): Promise<ExitCode> {
  const prepared = await prepareRun(environment);
  if (prepared.kind === 'stopped') {
    return prepared.exitCode;
  }
  const { plan } = prepared;

  describeDryRun(plan).forEach(environment.print);
  // ALL-3: a source that could not be read is a problem, even when others were read.
  return plan.unreachable.length === 0 ? exitCodes.succeeded : exitCodes.problemFound;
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

export function describeWorkItem(workItem: WorkItem): string[] {
  return [
    `  ${workItem.source}  ${toPrintableLine(workItem.id)}`,
    `    ${toPrintableLine(workItem.title)}`,
  ];
}

export function countOf(count: number, noun: string): string {
  return `${String(count)} ${noun}${count === 1 ? '' : 's'}`;
}
