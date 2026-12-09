import type { Question, TemplatePart, Verdict } from './triage-verdict.ts';
import type { WorkItem } from './work-item.ts';

/** A heading or label in the body that may start a section, with any text after its colon. */
interface SectionStart {
  readonly name: string;
  readonly content: string;
  /** The heading level (1 to 6). A label has no level and counts as the deepest one. */
  readonly level: number;
}

const minimumFirstWordLength = 4;
const minimumFenceLength = 3;
const deepestHeadingLevel = 6;
const noResponseText = '_no response_';
const examplePrefix = 'example:';

/**
 * Checks that the work item says something under every part of the template
 * (TRI-2). It looks only at the text, with no model and no clock, so the same
 * item and template always give the same verdict (TRI-3). It never returns
 * `outOfScope`: that judgement is not made from structure.
 */
export function checkStructure(workItem: WorkItem, parts: readonly TemplatePart[]): Verdict {
  const partNames = parts.map((part) => normaliseName(part.name));
  const placeholders = parts.map(placeholdersOf);
  const presentParts = findPresentParts(workItem.body, partNames, placeholders);

  const questions = parts.flatMap((part, index) =>
    presentParts.has(index) ? [] : [toQuestion(part)],
  );

  return questions.length === 0 ? { kind: 'ready' } : { kind: 'needsInformation', questions };
}

/**
 * Walks the body once and returns the indexes of the parts that have a
 * section with at least one line of real content. A section runs until the
 * next heading or label that names a part, or until a heading of the same or a
 * higher level that names nothing in the template (so a `## Target repository`
 * after the last part does not feed it). Placeholder text is not content: see
 * `countsAsContent`.
 */
function findPresentParts(
  body: string,
  partNames: readonly string[],
  placeholders: readonly ReadonlySet<string>[],
): Set<number> {
  const present = new Set<number>();
  const lines = body.split(/\r?\n/);
  let currentPart: number | undefined;
  let currentLevel = deepestHeadingLevel;
  let openFence: string | undefined;
  let inComment = false;

  const addContent = (text: string): void => {
    if (currentPart !== undefined && countsAsContent(text, placeholders[currentPart])) {
      present.add(currentPart);
    }
  };
  const begin = (part: number, start: SectionStart): void => {
    currentPart = part;
    currentLevel = start.level;
    addContent(start.content);
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    const text = line.trimStart();

    if (openFence !== undefined) {
      openFence = nextFenceState(openFence, fenceRunOf(text));
      if (text.trim() !== '' && currentPart !== undefined) {
        present.add(currentPart);
      }
      continue;
    }
    if (inComment) {
      inComment = !line.includes('-->');
      continue;
    }
    if (text.startsWith('<!--')) {
      inComment = !text.slice('<!--'.length).includes('-->');
      continue;
    }

    const fence = fenceRunOf(text);
    if (fence !== undefined) {
      openFence = fence;
      if (currentPart !== undefined) {
        present.add(currentPart);
      }
      continue;
    }

    const heading = headingOf(line);
    if (heading !== undefined) {
      const part = matchPart(heading.name, partNames);
      if (part !== undefined) {
        begin(part, heading);
      } else if (heading.level <= currentLevel) {
        currentPart = undefined;
      } else {
        addContent(line);
      }
      continue;
    }

    const setext = setextHeadingOf(line, lines[index + 1]);
    const setextPart = setext === undefined ? undefined : matchPart(setext.name, partNames);
    if (setext !== undefined && setextPart !== undefined) {
      begin(setextPart, setext);
      index += 1;
      continue;
    }

    const label = labelOf(line);
    const labelPart = label === undefined ? undefined : matchPart(label.name, partNames);
    if (label !== undefined && labelPart !== undefined) {
      begin(labelPart, label);
    } else {
      addContent(line);
    }
  }

  return present;
}

/**
 * Whether a line is something the author wrote. Not content: a blank line, a
 * quoted prompt (`>`, which the template uses), `_No response_` from an empty
 * issue form, and the part's own guidance or example copied back (`placeholders`).
 */
function countsAsContent(text: string, placeholders: ReadonlySet<string> | undefined): boolean {
  const trimmed = text.trim();
  if (trimmed === '' || trimmed.startsWith('>')) {
    return false;
  }
  const comparable = comparableText(trimmed);
  return comparable !== noResponseText && placeholders?.has(comparable) !== true;
}

/** The part's guidance and example, whole and sentence by sentence, in comparable form. */
function placeholdersOf(part: TemplatePart): Set<string> {
  const texts = [part.guidance, part.example ?? ''];
  const placeholders = new Set<string>();
  for (const text of texts) {
    for (const piece of [text, ...sentencesOf(text)]) {
      const comparable = comparableText(piece);
      if (comparable !== '') {
        placeholders.add(comparable);
      }
    }
  }
  return placeholders;
}

/** Splits after `.`, `!` or `?` that is followed by white space. One pass. */
function sentencesOf(text: string): string[] {
  const sentences: string[] = [];
  let start = 0;
  for (let position = 0; position < text.length; position += 1) {
    const isEnd = '.!?'.includes(text.charAt(position)) && text.charAt(position + 1).trim() === '';
    if (isEnd) {
      sentences.push(text.slice(start, position + 1));
      start = position + 1;
    }
  }
  sentences.push(text.slice(start));
  return sentences;
}

/** Lower case, white space collapsed to single spaces, without a leading `Example:`. */
function comparableText(text: string): string {
  const collapsed = text.trim().toLowerCase().split(/\s+/).join(' ');
  return collapsed.startsWith(examplePrefix)
    ? collapsed.slice(examplePrefix.length).trimStart()
    : collapsed;
}

/** The run of backticks or tildes that opens or closes a fenced code block (three or more), if the line starts with one. */
function fenceRunOf(text: string): string | undefined {
  const marker = text.charAt(0);
  if (marker !== '`' && marker !== '~') {
    return undefined;
  }
  let length = 1;
  while (text.charAt(length) === marker) {
    length += 1;
  }
  return length >= minimumFenceLength ? marker.repeat(length) : undefined;
}

/**
 * A fence closes only with the same character, at least as long as the opener
 * (CommonMark). The same rule as the Obsidian task parser, so one note is read
 * one way by both.
 */
function nextFenceState(openFence: string, fence: string | undefined): string | undefined {
  const closes =
    fence !== undefined &&
    fence.startsWith(openFence.charAt(0)) &&
    fence.length >= openFence.length;
  return closes ? undefined : openFence;
}

/**
 * A Markdown heading of any level, indented by at most three spaces, with any
 * text after a colon as its content (`## Goal: make login fast`). Written
 * without a regular expression so a very long line costs one pass.
 */
function headingOf(line: string): SectionStart | undefined {
  let position = 0;
  while (line.charAt(position) === ' ') {
    position += 1;
    if (position > 3) {
      return undefined;
    }
  }

  const hashesStart = position;
  while (line.charAt(position) === '#') {
    position += 1;
    if (position - hashesStart > deepestHeadingLevel) {
      return undefined;
    }
  }

  const next = line.charAt(position);
  if (position === hashesStart || (next !== '' && next !== ' ' && next !== '\t')) {
    return undefined;
  }
  const split = splitAtColon(line.slice(position));
  return { name: split.name, content: split.content, level: position - hashesStart };
}

/** A line of text underlined by `===` (level 1) or `---` (level 2) on the next line. */
function setextHeadingOf(line: string, nextLine: string | undefined): SectionStart | undefined {
  const text = line.trim();
  const level = nextLine === undefined ? undefined : underlineLevelOf(nextLine);
  if (level === undefined || text === '' || startsAnotherBlock(text)) {
    return undefined;
  }
  return { name: text, content: '', level };
}

function underlineLevelOf(line: string): number | undefined {
  const text = line.trim();
  const marker = text.charAt(0);
  if (marker !== '=' && marker !== '-') {
    return undefined;
  }
  for (let position = 1; position < text.length; position += 1) {
    if (text.charAt(position) !== marker) {
      return undefined;
    }
  }
  return marker === '=' ? 1 : 2;
}

/** Quotes, hashes and list items are not the text of a setext heading. */
function startsAnotherBlock(text: string): boolean {
  return (
    text.startsWith('>') ||
    text.startsWith('#') ||
    ['- ', '+ ', '* '].some((marker) => text.startsWith(marker))
  );
}

/**
 * `Name: text`, `**Name:** text`, `**Name**: text` or a bold `**Name**` on a
 * line by itself, optionally after a list marker.
 */
function labelOf(line: string): SectionStart | undefined {
  let text = line.trimStart();
  if (text.startsWith('- ') || text.startsWith('* ')) {
    text = text.slice(2).trimStart();
  }

  if (text.includes(':')) {
    return { ...splitAtColon(text), level: deepestHeadingLevel };
  }
  const bold = text.trimEnd();
  if (bold.length > 4 && bold.startsWith('**') && bold.endsWith('**')) {
    return { name: bold, content: '', level: deepestHeadingLevel };
  }
  return undefined;
}

/** The name before the first colon and the text after it (without the `**` that closes a bold name). */
function splitAtColon(text: string): { readonly name: string; readonly content: string } {
  const colon = text.indexOf(':');
  if (colon < 0) {
    return { name: text, content: '' };
  }

  const name = text.slice(0, colon);
  let content = text.slice(colon + 1);
  if (name.startsWith('**') && content.startsWith('**')) {
    content = content.slice(2);
  }
  return { name, content: content.trim() };
}

/** Exact name first, then the first word of a part name (`Acceptance:` for `Acceptance criteria`). */
function matchPart(name: string, partNames: readonly string[]): number | undefined {
  const normalised = normaliseName(name);
  const exact = partNames.indexOf(normalised);
  if (exact >= 0) {
    return exact;
  }
  if (normalised.length < minimumFirstWordLength) {
    return undefined;
  }
  const byFirstWord = partNames.findIndex((partName) => partName.split(/\s+/)[0] === normalised);
  return byFirstWord >= 0 ? byFirstWord : undefined;
}

/** Lower case, without surrounding space, bold or italic markers, or a trailing colon. Loops, not a regular expression, so a long run of markers is one pass. */
function normaliseName(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && isIgnoredAtEdge(text.charAt(start))) {
    start += 1;
  }
  while (end > start && isIgnoredAtEdge(text.charAt(end - 1))) {
    end -= 1;
  }
  return text.slice(start, end).toLowerCase();
}

function isIgnoredAtEdge(character: string): boolean {
  return character === '*' || character === '_' || character === ':' || character.trim() === '';
}

function toQuestion(part: TemplatePart): Question {
  const text =
    part.guidance === ''
      ? `There is no "${part.name}" part.`
      : `There is no "${part.name}" part. ${part.guidance}`;
  return part.example === undefined
    ? { part: part.name, text }
    : { part: part.name, text, example: part.example };
}
