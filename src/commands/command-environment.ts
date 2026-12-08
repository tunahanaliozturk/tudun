import type { RunCommand } from '../edge/run-command.ts';

/** Everything a command needs from the outside world, passed in so commands can be tested (C-17). */
export interface CommandEnvironment {
  /** The target repository: where `.tudun/` lives. */
  readonly repositoryDirectory: string;
  readonly runCommand: RunCommand;
  readonly print: (line: string) => void;
  readonly printError: (line: string) => void;
}

export const exitCodes = {
  succeeded: 0,
  /** The command ran and has a problem to report. */
  problemFound: 1,
  /** The command line itself was wrong; nothing ran. */
  wrongUsage: 2,
} as const;

export type ExitCode = (typeof exitCodes)[keyof typeof exitCodes];
