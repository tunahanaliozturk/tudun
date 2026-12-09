/** One open, tagged task found in a note (SRC-10). */
export interface ObsidianTask {
  /** The task text without the checkbox, the tudun tag, the repository field and a trailing block id. */
  readonly title: string;
  /** The indented lines beneath the task, with their common indentation removed. Empty when there are none. */
  readonly body: string;
  /** The other tags on the task line, without the `#`. */
  readonly labels: readonly string[];
  /** From an inline field `[repository:: owner/name]` on the task line or in the body. */
  readonly repository?: string;
  /** Target of the first `[[wikilink]]` on the task line. */
  readonly linkedNote?: string;
  /** From a trailing ` ^abc123` on the task line. */
  readonly blockId?: string;
  /** One-based line of the task in the note. */
  readonly line: number;
  /** One-based line after which a block written by tudun goes: the last body line with text, or the task line when there is no body. */
  readonly bodyEndLine: number;
  /** The whitespace such a block starts with: that of the first body line, or the task's own plus four spaces. */
  readonly bodyIndentation: string;
  /** Where tudun's own block already is in the note. Absent when tudun has written none (SRC-11). */
  readonly tudunBlock?: TudunBlockLocation;
}

/** The one-based first and last line of a block tudun wrote beneath a task. */
export interface TudunBlockLocation {
  readonly firstLine: number;
  readonly lastLine: number;
}

/** What the first line of tudun's block starts with. Every further line starts with `>`. */
export const tudunBlockStart = '> **tudun:**';

/**
 * The last line of every block tudun writes, at the block's indentation. A `>`
 * line after it belongs to the user, so it is body text and is never removed.
 */
export const tudunBlockEnd = '> <!-- /tudun -->';

const openTaskPattern = /^(\s*)[-*+] \[ \] (.*)$/;
const fencePattern = /^\s*(`{3,}|~{3,})/;
// These patterns run over text a stranger wrote (S-1). Each part can match in
// one way only, so a long line with no closing bracket is still read quickly.
const repositoryFieldPattern = /\[repository::[ \t]*([^\]\s]+)[ \t]*\]/;
const blockIdPattern = /\s\^([A-Za-z0-9-]+)\s*$/;
/** A whole link, capturing its target and, when it has one, the words shown in its place. */
const wikilinkTextPattern = /\[\[([^\][|]*)(?:\|([^\][]*))?\]\]/g;
// The target stops at `|` or `#`, and only then may the rest of the link follow,
// so no two parts can match the same characters.
const wikilinkPattern = /\[\[([^\][|#]*)(?:[|#][^\][]*)?\]\]/;
const tabWidth = 4;
// Obsidian tags may contain letters, digits, underscore, hyphen and slash.
const tagCharacters = String.raw`[\p{L}\p{N}_/-]`;

/**
 * Finds the open tasks that carry `#tag`, in the order they appear.
 * Checked tasks, untagged tasks and anything inside a fenced code block are
 * left out (SRC-2). A tagged task nested under another tagged task is listed
 * as its own task and also stays in its parent's body.
 */
export function parseTasks(noteText: string, tag: string): ObsidianTask[] {
  const lines = noteText.split(/\r?\n/);
  const tasks: ObsidianTask[] = [];
  let openFence: string | undefined;

  for (const [index, line] of lines.entries()) {
    const fence = fencePattern.exec(line)?.[1];
    if (fence !== undefined) {
      openFence = nextFenceState(openFence, fence);
      continue;
    }
    if (openFence !== undefined) {
      continue;
    }
    const task = parseTaskLine(line, tag);
    if (task !== undefined) {
      tasks.push({ ...task.fields, line: index + 1, ...bodyOf(lines, index, task) });
    }
  }
  return tasks;
}

function nextFenceState(openFence: string | undefined, fence: string): string | undefined {
  if (openFence === undefined) {
    return fence;
  }
  // A fence closes only with the same character, at least as long as the opener.
  const closes = fence.startsWith(openFence[0] ?? '') && fence.length >= openFence.length;
  return closes ? undefined : openFence;
}

interface ParsedTaskLine {
  readonly indentation: string;
  readonly fields: Omit<
    ObsidianTask,
    'body' | 'line' | 'bodyEndLine' | 'bodyIndentation' | 'tudunBlock'
  >;
}

function parseTaskLine(line: string, tag: string): ParsedTaskLine | undefined {
  const match = openTaskPattern.exec(line);
  if (match === null) {
    return undefined;
  }
  const [, indentation = '', text = ''] = match;
  const tagPattern = new RegExp(
    String.raw`(?<!\S)#${escapeRegExp(tag)}(?!${tagCharacters})`,
    'giu',
  );
  if (!tagPattern.test(text)) {
    return undefined;
  }

  const blockId = blockIdPattern.exec(text)?.[1];
  const repository = repositoryFieldPattern.exec(text)?.[1];
  const linkedNote = wikilinkPattern.exec(text)?.[1]?.trim();
  const title = text
    .replace(blockIdPattern, '')
    .replace(repositoryFieldPattern, '')
    .replace(tagPattern, '')
    .replace(wikilinkTextPattern, (_link, target: string, alias?: string) => alias ?? target)
    .replace(/\s{2,}/g, ' ')
    .trim();

  return {
    indentation,
    fields: {
      title,
      labels: otherTags(text, tag),
      ...(repository ? { repository } : {}),
      ...(linkedNote ? { linkedNote } : {}),
      ...(blockId ? { blockId } : {}),
    },
  };
}

function otherTags(text: string, tag: string): string[] {
  const labels: string[] = [];
  for (const match of text.matchAll(new RegExp(String.raw`(?<!\S)#(${tagCharacters}+)`, 'gu'))) {
    const name = match[1] ?? '';
    if (name.toLowerCase() !== tag.toLowerCase()) {
      labels.push(name);
    }
  }
  return labels;
}

type TaskBeneath = Pick<
  ObsidianTask,
  'body' | 'repository' | 'bodyEndLine' | 'bodyIndentation' | 'tudunBlock'
>;

/** Everything read from the lines beneath a task line. */
function bodyOf(lines: readonly string[], taskIndex: number, task: ParsedTaskLine): TaskBeneath {
  const rawLines = indentedLinesBeneath(lines, taskIndex, indentationWidth(task.indentation));
  const blocks = findTudunBlocks(rawLines);
  const isBlockLine = markBlockLines(rawLines.length, blocks);
  const ownBlock = findOwnBlock(rawLines, blocks, isBlockLine);
  const keptLines = rawLines.filter((_line, index) => !isBlockLine[index]);
  const dedented = removeCommonIndentation(keptLines);

  let repository = task.fields.repository;
  const kept: string[] = [];
  for (const line of dedented) {
    const field = repositoryFieldPattern.exec(line);
    if (field === null) {
      kept.push(line);
      continue;
    }
    const fieldValue = field[1];
    if (fieldValue !== undefined && fieldValue !== '') {
      repository ??= fieldValue;
    }
    const rest = line.replace(repositoryFieldPattern, '').trim();
    if (rest !== '') {
      kept.push(rest);
    }
  }

  const firstLineWithText = rawLines.find((line) => line.trim() !== '');
  const lastIndexWithText = rawLines.findLastIndex(
    (line, index) => line.trim() !== '' && (ownBlock === undefined || !isIn(ownBlock, index)),
  );
  const taskLine = taskIndex + 1;
  return {
    body: trimBlankEdges(kept).join('\n'),
    ...(repository === undefined ? {} : { repository }),
    // The lines beneath start on the line after the task line, so index 0 is line taskLine + 1.
    bodyEndLine: taskLine + lastIndexWithText + 1,
    bodyIndentation:
      firstLineWithText === undefined
        ? `${task.indentation}${' '.repeat(tabWidth)}`
        : leadingWhitespace(firstLineWithText),
    ...(ownBlock === undefined
      ? {}
      : {
          tudunBlock: {
            firstLine: taskLine + ownBlock.first + 1,
            lastLine: taskLine + ownBlock.last + 1,
          },
        }),
  };
}

/** Zero-based line indexes into the lines beneath a task, both ends included. */
interface LineRange {
  readonly first: number;
  readonly last: number;
}

function markBlockLines(lineCount: number, blocks: readonly LineRange[]): boolean[] {
  const isBlockLine = Array<boolean>(lineCount).fill(false);
  for (const block of blocks) {
    isBlockLine.fill(true, block.first, block.last + 1);
  }
  return isBlockLine;
}

function isIn(range: LineRange, index: number): boolean {
  return index >= range.first && index <= range.last;
}

/**
 * Finds what tudun wrote: from a line that starts with `> **tudun:**` to the end
 * marker at the same indentation, both included. A block without an end marker
 * (written before the marker existed, or edited by the user) is the start line
 * and the `>` lines right after it at that indentation. A quote the user wrote
 * stays text.
 */
function findTudunBlocks(rawLines: readonly string[]): LineRange[] {
  const blocks: LineRange[] = [];
  let index = 0;
  while (index < rawLines.length) {
    if (!(rawLines[index] ?? '').trimStart().startsWith(tudunBlockStart)) {
      index += 1;
      continue;
    }
    const last = lastLineOfBlock(rawLines, index);
    blocks.push({ first: index, last });
    index = last + 1;
  }
  return blocks;
}

function lastLineOfBlock(rawLines: readonly string[], first: number): number {
  const width = indentationWidth(leadingWhitespace(rawLines[first] ?? ''));
  let last = first;
  for (let index = first + 1; index < rawLines.length; index += 1) {
    const line = rawLines[index] ?? '';
    const text = line.trimStart();
    if (indentationWidth(leadingWhitespace(line)) !== width || !text.startsWith('>')) {
      break;
    }
    last = index;
    if (text.trimEnd() === tudunBlockEnd) {
      return last;
    }
  }
  // No end marker before the quote ended: only the quote lines seen so far.
  return last;
}

/**
 * The block that belongs to this task is the first one at the level of its
 * body text. A deeper one belongs to a task nested in this one's body.
 */
function findOwnBlock(
  rawLines: readonly string[],
  blocks: readonly LineRange[],
  isBlockLine: readonly boolean[],
): LineRange | undefined {
  const textWidth = rawLines
    .filter((line, index) => line.trim() !== '' && !isBlockLine[index])
    .reduce((least, line) => Math.min(least, indentationWidth(leadingWhitespace(line))), Infinity);
  return blocks.find(
    (block) => indentationWidth(leadingWhitespace(rawLines[block.first] ?? '')) <= textWidth,
  );
}

function indentedLinesBeneath(
  lines: readonly string[],
  taskIndex: number,
  taskIndentation: number,
): string[] {
  const beneath: string[] = [];
  for (const line of lines.slice(taskIndex + 1)) {
    const isBlank = line.trim() === '';
    if (!isBlank && indentationWidth(leadingWhitespace(line)) <= taskIndentation) {
      break;
    }
    beneath.push(line);
  }
  return beneath;
}

function removeCommonIndentation(lines: readonly string[]): string[] {
  // Tabs become spaces first, so a line indented with tabs and one indented
  // with spaces to the same depth lose the same amount.
  const expanded = lines.map(expandLeadingTabs);
  const common = expanded
    .filter((line) => line.trim() !== '')
    .reduce((least, line) => Math.min(least, leadingWhitespace(line).length), Infinity);
  return expanded.map((line) => (line.trim() === '' ? '' : line.slice(common).trimEnd()));
}

function expandLeadingTabs(line: string): string {
  const indentation = leadingWhitespace(line);
  return indentation.replaceAll('\t', ' '.repeat(tabWidth)) + line.slice(indentation.length);
}

function trimBlankEdges(lines: readonly string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start]?.trim() === '') {
    start += 1;
  }
  while (end > start && lines[end - 1]?.trim() === '') {
    end -= 1;
  }
  return lines.slice(start, end);
}

function leadingWhitespace(line: string): string {
  return /^\s*/.exec(line)?.[0] ?? '';
}

// A tab counts as four columns, which is how Obsidian indents list items.
function indentationWidth(whitespace: string): number {
  return whitespace.replaceAll('\t', ' '.repeat(tabWidth)).length;
}

function escapeRegExp(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
}
