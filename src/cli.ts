#!/usr/bin/env node
import { runTudun } from './commands/tudun.ts';
import { runCommand } from './edge/run-command.ts';

process.exitCode = await runTudun(process.argv.slice(2), {
  repositoryDirectory: process.cwd(),
  runCommand,
  print: (line) => {
    console.log(line);
  },
  printError: (line) => {
    console.error(line);
  },
});
