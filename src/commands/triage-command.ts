import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ticketTemplatePath } from '../core/configuration.ts';
import type { StandardsPaths } from '../core/configuration.ts';
import { describeQuestions } from '../core/describe-questions.ts';
import { toPrintableLine } from '../core/printable.ts';
import { parseTicketTemplate } from '../core/ticket-template.ts';
import { memoryKeyOf, triage } from '../core/triage.ts';
import type { RememberedVerdict, TriageOutcome } from '../core/triage.ts';
import type { TemplatePart, Verdict } from '../core/triage-verdict.ts';
import type { ItemUpdate, Source, UpdateResult } from '../core/work-item.ts';
import { readTriageMemory, writeTriageMemory } from '../edge/triage-memory.ts';
import { exitCodes } from './command-environment.ts';
import type { CommandEnvironment, ExitCode } from './command-environment.ts';
import { countOf, describeWorkItem } from './dry-run-command.ts';
import { prepareRun } from './prepare-run.ts';

type JudgedOutcome = Extract<TriageOutcome, { kind: 'judged' }>;

const verdictWords: Record<Verdict['kind'], string> = {
  ready: 'ready',
  needsInformation: 'needs information',
  outOfScope: 'out of scope',
};

/**
 * `tudun triage`: checks every marked work item against the ticket template
 * and asks at the source for what is missing (TRI-1, TRI-6). With `--dry-run`
 * it reports the same verdicts and writes nothing (ALL-4).
 */
export async function runTriageCommand(
  options: { readonly dryRun: boolean },
  environment: CommandEnvironment,
): Promise<ExitCode> {
  const prepared = await prepareRun(environment);
  if (prepared.kind === 'stopped') {
    return prepared.exitCode;
  }
  const { configuration, sources, plan } = prepared;
  const { repositoryDirectory } = environment;

  const missingStandards = await findMissingStandards(repositoryDirectory, configuration.standards);
  if (missingStandards.length > 0) {
    // TRI-8: without standards an agent has no rules to work by, so no item may pass.
    environment.printError(
      `Triage passes nothing into this repository, because its standards files are missing: ${missingStandards.join(', ')}. Run \`tudun init\` to create them, then fill them in.`,
    );
    return exitCodes.problemFound;
  }

  const template = await readTemplate(repositoryDirectory);
  if (template.kind === 'unusable') {
    environment.printError(template.reason);
    return exitCodes.problemFound;
  }

  const remembered = await readTriageMemory(repositoryDirectory);
  if (remembered.kind === 'unreadable') {
    environment.printError(remembered.reason);
    return exitCodes.problemFound;
  }
  const { memory } = remembered;

  const outcomes = triage(plan, template.parts, configuration.risk, memory);
  const itemCount = countOf(outcomes.length, 'work item');
  const lines = options.dryRun
    ? ['Dry run: nothing was written and nothing was remembered.', '', `Triage of ${itemCount}:`]
    : [`Triage of ${itemCount}:`];
  let everythingWritten = true;

  // One item at a time: a failure half-way leaves the earlier items written and remembered.
  for (const outcome of outcomes) {
    lines.push(...describeWorkItem(outcome.workItem));
    if (outcome.kind === 'unchanged') {
      lines.push(
        `    ${verdictWords[outcome.verdict]}, and unchanged since tudun said so. Left alone.`,
      );
      continue;
    }
    lines.push(...describeVerdict(outcome));
    if (outcome.alreadySaid) {
      lines.push(
        '    The item changed, and tudun has said this already. Nothing was written again.',
      );
    }
    if (options.dryRun) {
      continue;
    }

    const written: UpdateResult = outcome.alreadySaid
      ? { kind: 'written' }
      : await writeVerdict(outcome, sources);
    if (written.kind === 'written') {
      // ponytail: entries for items that are gone are never removed; prune when the file gets big.
      memory.set(memoryKeyOf(outcome.workItem), rememberedFrom(outcome));
      const saved = await writeTriageMemory(repositoryDirectory, memory);
      if (saved.kind === 'failed') {
        environment.printError(saved.reason);
        everythingWritten = false;
      }
    } else {
      lines.push(`    Could not write this to its source: ${toPrintableLine(written.reason)}`);
      everythingWritten = false;
    }
  }

  if (plan.unreachable.length > 0) {
    lines.push('', `Could not be read (${countOf(plan.unreachable.length, 'source')}):`);
    for (const { source, reason } of plan.unreachable) {
      lines.push(`  ${source}: ${toPrintableLine(reason)}`);
    }
  }

  lines.forEach(environment.print);
  // ALL-3: a source that could not be read or written is a problem. A thin ticket is not: that is triage working.
  return everythingWritten && plan.unreachable.length === 0
    ? exitCodes.succeeded
    : exitCodes.problemFound;
}

async function findMissingStandards(
  repositoryDirectory: string,
  standards: StandardsPaths,
): Promise<string[]> {
  const missing: string[] = [];
  const paths = [
    standards.index,
    standards.architecture,
    standards.decisions,
    standards.code,
    standards.security,
    standards.quality,
  ];
  for (const path of paths) {
    try {
      await access(join(repositoryDirectory, path));
    } catch {
      missing.push(path);
    }
  }
  return missing;
}

type Template =
  | { readonly kind: 'read'; readonly parts: readonly TemplatePart[] }
  | { readonly kind: 'unusable'; readonly reason: string };

/** TRI-10: the template is the repository's own file, read on every run. */
async function readTemplate(repositoryDirectory: string): Promise<Template> {
  let markdown: string;
  try {
    markdown = await readFile(join(repositoryDirectory, ticketTemplatePath), 'utf8');
  } catch {
    return {
      kind: 'unusable',
      reason: `Cannot read ${ticketTemplatePath}, which says what a work item must contain. Run \`tudun init\` to create it.`,
    };
  }
  const parts = parseTicketTemplate(markdown);
  if (parts.length === 0) {
    return {
      kind: 'unusable',
      reason: `${ticketTemplatePath} names no part to check. Give it a \`## \` heading for each thing a work item must say, such as \`## Goal\`.`,
    };
  }
  return { kind: 'read', parts };
}

function describeVerdict(outcome: JudgedOutcome): string[] {
  const { verdict, risk } = outcome;
  const lines: string[] = [];
  if (verdict.kind === 'needsInformation') {
    const parts = verdict.questions.map((question) => toPrintableLine(question.part)).join(', ');
    lines.push(`    needs information: ${parts}`);
  } else if (verdict.kind === 'outOfScope') {
    lines.push(`    out of scope: ${toPrintableLine(verdict.reason)}`);
  } else {
    lines.push('    ready');
  }
  lines.push(`    risk: ${risk.riskClass}`);
  lines.push(...risk.reasons.map((reason) => `      ${toPrintableLine(reason)}`));
  return lines;
}

async function writeVerdict(
  outcome: JudgedOutcome,
  sources: readonly Source[],
): Promise<UpdateResult> {
  const source = sources.find((candidate) => candidate.name === outcome.workItem.source);
  if (source === undefined) {
    return { kind: 'failed', reason: `No source named ${outcome.workItem.source} is configured.` };
  }
  try {
    return await source.postUpdate(outcome.workItem, updateFor(outcome.verdict));
  } catch (error) {
    // A source returns its failures. One that throws anyway must not stop the other items.
    const detail = error instanceof Error ? error.message : String(error);
    return { kind: 'failed', reason: `It failed in a way tudun did not expect (${detail}).` };
  }
}

function updateFor(verdict: Verdict): ItemUpdate {
  switch (verdict.kind) {
    case 'ready':
      return { state: 'ready' };
    case 'needsInformation':
      return { state: 'needsInformation', text: describeQuestions(verdict.questions) };
    case 'outOfScope':
      return { state: 'outOfScope', text: `This is out of scope for tudun: ${verdict.reason}` };
  }
}

function rememberedFrom(outcome: JudgedOutcome): RememberedVerdict {
  return { revision: outcome.revision, verdict: outcome.verdict.kind, said: outcome.said };
}
