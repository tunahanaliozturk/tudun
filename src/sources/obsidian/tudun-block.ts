import { tudunBlockStart, type ObsidianTask } from './parse-tasks.ts';

/**
 * Returns the note with tudun's words as a quote block beneath the task (SRC-11):
 * the task's earlier block is removed, the new one goes after its last body
 * line, and every other line stays as it was, line ending included.
 */
export function replaceTudunBlock(noteText: string, task: ObsidianTask, text: string): string {
  const lineEnding = /\r?\n/.exec(noteText)?.[0] ?? '\n';
  const blockLines = formatBlock(text, task.bodyIndentation);
  const output: string[] = [];

  // Splitting after each "\n" keeps every line's own ending, so it can be written back unchanged.
  for (const [index, line] of noteText.split(/(?<=\n)/).entries()) {
    const lineNumber = index + 1;
    if (task.tudunBlock !== undefined && isBetween(lineNumber, task.tudunBlock)) {
      continue;
    }
    if (lineNumber !== task.bodyEndLine) {
      output.push(line);
    } else if (line.endsWith('\n')) {
      output.push(line, ...blockLines.map((blockLine) => blockLine + lineEnding));
    } else {
      // The note ends here without a line ending, and stays that way after the block.
      output.push(line + lineEnding, blockLines.join(lineEnding));
    }
  }
  return output.join('');
}

function isBetween(lineNumber: number, range: { firstLine: number; lastLine: number }): boolean {
  return lineNumber >= range.firstLine && lineNumber <= range.lastLine;
}

/** `> **tudun:** first line`, then `> line` for each further line and a bare `>` for a blank one. */
function formatBlock(text: string, indentation: string): string[] {
  return text
    .trimEnd()
    .split(/\r?\n/)
    .map((line, index) =>
      `${indentation}${index === 0 ? `${tudunBlockStart} ` : '> '}${line}`.trimEnd(),
    );
}
