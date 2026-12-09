import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import { asRecord } from '../core/as-record.ts';
import { exitCodes } from './command-environment.ts';
import type { CommandEnvironment, ExitCode } from './command-environment.ts';
import { runDryRunCommand } from './dry-run-command.ts';
import { runInitCommand } from './init-command.ts';
import { runTriageCommand } from './triage-command.ts';

const usage = `tudun turns well-written work items into reviewed pull requests. It never merges.

Usage:
  tudun init [--dry-run]   Write the standards skeleton into this repository.
                           Files that exist are left alone.
  tudun run --dry-run      List the work items a run would pick up. Writes nothing.
  tudun triage [--dry-run] Check each work item against the ticket template and ask
                           at its source for what is missing. With --dry-run it
                           only reports.
  tudun --help             Show this text.
  tudun --version          Show the version.

Run it in the root of the target repository, where .tudun/ lives.`;

/** Reads the command line and runs the one command it names. Returns the process exit code. */
export async function runTudun(
  commandLine: readonly string[],
  environment: CommandEnvironment,
): Promise<ExitCode> {
  const parsed = parseCommandLine(commandLine);
  if (parsed.kind === 'wrongUsage') {
    environment.printError(parsed.message);
    environment.printError('Run `tudun --help` to see the commands.');
    return exitCodes.wrongUsage;
  }

  switch (parsed.kind) {
    case 'help':
      environment.print(usage);
      return exitCodes.succeeded;
    case 'version':
      environment.print(await readVersion());
      return exitCodes.succeeded;
    case 'init':
      return runInitCommand({ dryRun: parsed.dryRun }, environment);
    case 'dryRun':
      return runDryRunCommand(environment);
    case 'triage':
      return runTriageCommand({ dryRun: parsed.dryRun }, environment);
  }
}

type ParsedCommandLine =
  | { readonly kind: 'help' }
  | { readonly kind: 'version' }
  | { readonly kind: 'init'; readonly dryRun: boolean }
  | { readonly kind: 'dryRun' }
  | { readonly kind: 'triage'; readonly dryRun: boolean }
  | { readonly kind: 'wrongUsage'; readonly message: string };

function parseCommandLine(commandLine: readonly string[]): ParsedCommandLine {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...commandLine],
      options: {
        'dry-run': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', default: false },
      },
      allowPositionals: true,
    });
  } catch (error) {
    // parseArgs throws for an option it does not know. That is the user's typing, not a fault in tudun.
    return { kind: 'wrongUsage', message: error instanceof Error ? error.message : String(error) };
  }

  const { values, positionals } = parsed;
  if (values.help) {
    return { kind: 'help' };
  }
  if (values.version) {
    return { kind: 'version' };
  }

  const [command, ...extraWords] = positionals;
  if (command === undefined) {
    return { kind: 'help' };
  }
  if (extraWords.length > 0) {
    return {
      kind: 'wrongUsage',
      message: `Unexpected words after \`${command}\`: ${extraWords.join(' ')}`,
    };
  }
  if (command === 'init') {
    return { kind: 'init', dryRun: values['dry-run'] };
  }
  if (command === 'triage') {
    return { kind: 'triage', dryRun: values['dry-run'] };
  }
  if (command === 'run') {
    if (values['dry-run']) {
      return { kind: 'dryRun' };
    }
    return {
      kind: 'wrongUsage',
      message:
        'This version of tudun can only list what a run would pick up. Nothing was read or started. Use `tudun run --dry-run`.',
    };
  }
  return { kind: 'wrongUsage', message: `Unknown command \`${command}\`.` };
}

async function readVersion(): Promise<string> {
  // package.json sits two levels up from both src/commands/ and the built dist/commands/.
  const packageText = await readFile(new URL('../../package.json', import.meta.url), 'utf8');
  const parsedPackage: unknown = JSON.parse(packageText);
  const version = asRecord(parsedPackage)?.version;
  if (typeof version !== 'string') {
    throw new Error(
      'tudun cannot read its own version from package.json. The installation is damaged; reinstall tudun.',
    );
  }
  return version;
}
