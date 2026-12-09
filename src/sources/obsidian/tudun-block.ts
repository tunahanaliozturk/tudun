import { tudunBlockEnd, tudunBlockStart, type ObsidianTask } from './parse-tasks.ts';

/** The end marker without its quote mark, which a line of the text would turn into the marker. */
const endMarkerText = tudunBlockEnd.slice('> '.length);

/**
 * Returns the note with tudun's words as a quote block beneath the task (SRC-11):
 * the task's earlier block is removed, the new one goes after its last body
 * line, and every other line stays as it was, line ending included.
 */
export function replaceTudunBlock(noteText: string, task: ObsidianTask, text: string): string {
  const lineEnding = /\r?\n/.exec(noteText)?.[0] ?? '\n';
  return rewrite(noteText, task, formatBlock(text, task.bodyIndentation), lineEnding);
}

/** Returns the note without the task's tudun block. Every other line stays as it was. */
export function removeTudunBlock(noteText: string, task: ObsidianTask): string {
  return rewrite(noteText, task, [], '');
}

function rewrite(
  noteText: string,
  task: ObsidianTask,
  blockLines: readonly string[],
  lineEnding: string,
): string {
  const output: string[] = [];

  // Splitting after each "\n" keeps every line's own ending, so it can be written back unchanged.
  for (const [index, line] of noteText.split(/(?<=\n)/).entries()) {
    const lineNumber = index + 1;
    if (task.tudunBlock !== undefined && isBetween(lineNumber, task.tudunBlock)) {
      continue;
    }
    if (blockLines.length === 0 || lineNumber !== task.bodyEndLine) {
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

/**
 * `> **tudun:** first line`, then `> line` for each further line and a bare `>`
 * for a blank one, then the end marker. The end marker is what tells reading
 * where the block stops, so a line of the text that looks like it is blanked.
 */
function formatBlock(text: string, indentation: string): string[] {
  const lines = text
    .trimEnd()
    .split(/\r?\n/)
    .map((line, index) =>
      `${indentation}${index === 0 ? `${tudunBlockStart} ` : '> '}${line.replaceAll(endMarkerText, '')}`.trimEnd(),
    );
  return [...lines, `${indentation}${tudunBlockEnd}`];
}
