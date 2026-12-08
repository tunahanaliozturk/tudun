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
}

const openTaskPattern = /^(\s*)[-*+] \[ \] (.*)$/;
const fencePattern = /^\s*(`{3,}|~{3,})/;
// These patterns run over text a stranger wrote (S-1). Each part can match in
// one way only, so a long line with no closing bracket is still read quickly.
const repositoryFieldPattern = /\[repository::[ \t]*([^\]\s]*)[ \t]*\]/;
const blockIdPattern = /\s\^([A-Za-z0-9-]+)\s*$/;
/** A whole link, capturing its target and, when it has one, the words shown in its place. */
const wikilinkTextPattern = /\[\[([^\][|]*)(?:\|([^\][]*))?\]\]/g;
const wikilinkPattern = /\[\[([^\][|#]*)[^\][]*\]\]/;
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
  readonly indentation: number;
  readonly fields: Omit<ObsidianTask, 'body' | 'line'>;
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
    indentation: indentationWidth(indentation),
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

/** The body text of a task, and the repository when the task line gave none. */
function bodyOf(
  lines: readonly string[],
  taskIndex: number,
  task: ParsedTaskLine,
): { body: string; repository?: string } {
  const rawLines = indentedLinesBeneath(lines, taskIndex, task.indentation);
  const dedented = removeCommonIndentation(rawLines);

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

  const body = trimBlankEdges(kept).join('\n');
  return repository === undefined ? { body } : { body, repository };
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
