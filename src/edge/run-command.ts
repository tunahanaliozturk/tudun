import { execFile } from 'node:child_process';

export interface CommandRequest {
  readonly command: string;
  /** Passed as an argument array, never through a shell (S-2). */
  readonly arguments: readonly string[];
  /** Names of the environment variables the child may see (S-6). Nothing else is passed on. */
  readonly environmentNames: readonly string[];
  readonly timeoutMilliseconds: number;
}

export type CommandResult =
  | {
      readonly kind: 'finished';
      readonly exitCode: number;
      readonly stdout: string;
      readonly stderr: string;
    }
  | { readonly kind: 'notStarted'; readonly reason: string }
  | { readonly kind: 'timedOut' };

export type RunCommand = (request: CommandRequest) => Promise<CommandResult>;

/** What every child needs to start at all on Windows, macOS and Linux. */
const baseEnvironmentNames = ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR'];

const maximumOutputBytes = 16 * 1024 * 1024;

/** Starts a program and collects its output. A program that cannot start is a value, not an exception (C-23). */
export const runCommand: RunCommand = (request) =>
  new Promise((resolve) => {
    const options = {
      env: pickEnvironment([...baseEnvironmentNames, ...request.environmentNames]),
      timeout: request.timeoutMilliseconds,
      maxBuffer: maximumOutputBytes,
      windowsHide: true,
    };
    execFile(request.command, [...request.arguments], options, (error, stdout, stderr) => {
      if (error === null) {
        resolve({ kind: 'finished', exitCode: 0, stdout, stderr });
      } else if (error.killed === true) {
        resolve({ kind: 'timedOut' });
      } else if (typeof error.code === 'number') {
        resolve({ kind: 'finished', exitCode: error.code, stdout, stderr });
      } else {
        resolve({ kind: 'notStarted', reason: error.message });
      }
    });
  });

function pickEnvironment(names: readonly string[]): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {};
  for (const name of names) {
    const value = process.env[name];
    if (value !== undefined) {
      environment[name] = value;
    }
  }
  return environment;
}
