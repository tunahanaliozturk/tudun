import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { delimiter, isAbsolute, join } from 'node:path';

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
export const runCommand: RunCommand = async (request) => {
  const program = await findProgram(request.command);
  if (program === undefined) {
    return { kind: 'notStarted', reason: `${request.command} was not found on the PATH.` };
  }
  return startProgram(program, request);
};

function startProgram(program: string, request: CommandRequest): Promise<CommandResult> {
  return new Promise((resolve) => {
    const options = {
      env: pickEnvironment([...baseEnvironmentNames, ...request.environmentNames]),
      timeout: request.timeoutMilliseconds,
      maxBuffer: maximumOutputBytes,
      windowsHide: true,
    };
    execFile(program, [...request.arguments], options, (error, stdout, stderr) => {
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
}

/**
 * Finds a program by looking only in the absolute directories of the PATH.
 *
 * tudun runs inside a target repository, whose files are not trusted. Left to
 * the operating system, a bare name such as `gh` is looked up in the current
 * directory first on Windows, so a `gh.exe` committed to the repository would
 * run in place of the real one. A relative PATH entry has the same problem.
 */
async function findProgram(command: string): Promise<string | undefined> {
  if (isAbsolute(command)) {
    return command;
  }
  if (command.includes('/') || command.includes('\\')) {
    return undefined;
  }

  const directories = (process.env.PATH ?? process.env.Path ?? '')
    .split(delimiter)
    .filter((directory) => isAbsolute(directory));
  const extensions =
    process.platform === 'win32' ? (process.env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';') : [''];

  for (const directory of directories) {
    for (const extension of extensions) {
      const candidate = join(directory, command + extension);
      if (await isFile(candidate)) {
        return candidate;
      }
    }
  }
  return undefined;
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    // A PATH entry that does not exist or cannot be read holds no program; the search goes on.
    return false;
  }
}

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
