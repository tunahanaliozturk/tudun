import { defaultStandardsPaths } from '../core/configuration.ts';
import { toPrintableLine } from '../core/printable.ts';
import { initializeRepository } from '../setup/initialize-repository.ts';
import type { FileOutcome } from '../setup/initialize-repository.ts';
import { exitCodes } from './command-environment.ts';
import type { CommandEnvironment, ExitCode } from './command-environment.ts';
import { loadConfiguration } from './load-configuration.ts';

export interface InitOptions {
  readonly dryRun: boolean;
}

/** `tudun init`: writes the standards skeleton, and says what it created and what it left alone (STD-7). */
export async function runInitCommand(
  options: InitOptions,
  environment: CommandEnvironment,
): Promise<ExitCode> {
  const loaded = await loadConfiguration(environment.repositoryDirectory);
  if (loaded.kind === 'invalid') {
    loaded.messages.forEach(environment.printError);
    return exitCodes.problemFound;
  }
  // A repository being set up for the first time has no configuration yet.
  const standards =
    loaded.kind === 'loaded' ? loaded.configuration.standards : defaultStandardsPaths;

  const outcomes = await initializeRepository({
    repositoryDirectory: environment.repositoryDirectory,
    standards,
    dryRun: options.dryRun,
  });

  if (options.dryRun) {
    environment.print('Dry run: nothing was written.');
  }
  outcomes.map(describeOutcome).forEach(environment.print);
  const hasFailure = outcomes.some((outcome) => outcome.kind === 'failed');
  return hasFailure ? exitCodes.problemFound : exitCodes.succeeded;
}

function describeOutcome(outcome: FileOutcome): string {
  const path = toPrintableLine(outcome.path);
  switch (outcome.kind) {
    case 'created':
      return `  created       ${path}`;
    case 'wouldCreate':
      return `  would create  ${path}`;
    case 'leftAlone':
      return `  left alone    ${path} (it already exists)`;
    case 'failed':
      return `  failed        ${path}: ${toPrintableLine(outcome.reason)}`;
  }
}
