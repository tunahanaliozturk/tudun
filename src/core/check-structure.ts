import type { Question, TemplatePart, Verdict } from './triage-verdict.ts';
import type { WorkItem } from './work-item.ts';

/** A heading or label in the body that may start a section, with any text after a label's colon. */
interface SectionStart {
  readonly name: string;
  readonly content: string;
}

const minimumFirstWordLength = 4;
const fenceMarkers = ['```', '~~~'];

/**
 * Checks that the work item says something under every part of the template
 * (TRI-2). It looks only at the text, with no model and no clock, so the same
 * item and template always give the same verdict (TRI-3). It never returns
 * `outOfScope`: that judgement is not made from structure.
 */
export function checkStructure(workItem: WorkItem, parts: readonly TemplatePart[]): Verdict {
  const partNames = parts.map((part) => normaliseName(part.name));
  const presentParts = findPresentParts(workItem.body, partNames);

  const questions = parts.flatMap((part, index) =>
    presentParts.has(index) ? [] : [toQuestion(part)],
  );

  return questions.length === 0 ? { kind: 'ready' } : { kind: 'needsInformation', questions };
}

/**
 * Walks the body once and returns the indexes of the parts that have a
 * section with at least one non-blank line. A section runs until the next
 * heading or label that names a part, so headings that name nothing in the
 * template are ordinary content.
 */
function findPresentParts(body: string, partNames: readonly string[]): Set<number> {
  const present = new Set<number>();
  let currentPart: number | undefined;
  let openFence: string | undefined;

  for (const line of body.split(/\r?\n/)) {
    const isBlank = line.trim() === '';

    if (openFence !== undefined) {
      if (line.trimStart().startsWith(openFence)) {
        openFence = undefined;
      }
      addContent(present, currentPart, isBlank);
      continue;
    }

    openFence = fenceMarkerOf(line);
    if (openFence !== undefined) {
      addContent(present, currentPart, isBlank);
      continue;
    }

    const start = sectionStartOf(line);
    const startedPart = start === undefined ? undefined : matchPart(start.name, partNames);
    if (start !== undefined && startedPart !== undefined) {
      currentPart = startedPart;
      addContent(present, currentPart, start.content === '');
    } else {
      addContent(present, currentPart, isBlank);
    }
  }

  return present;
}

function addContent(present: Set<number>, part: number | undefined, isBlank: boolean): void {
  if (part !== undefined && !isBlank) {
    present.add(part);
  }
}

/** A fenced code block opens with three backticks or tildes; its content cannot start a section. */
function fenceMarkerOf(line: string): string | undefined {
  const text = line.trimStart();
  return fenceMarkers.find((marker) => text.startsWith(marker));
}

function sectionStartOf(line: string): SectionStart | undefined {
  const headingName = headingNameOf(line);
  if (headingName !== undefined) {
    return { name: headingName, content: '' };
  }
  return labelOf(line);
}

/** A Markdown heading of any level, indented by at most three spaces. Written without a regular expression so a very long line costs one pass. */
function headingNameOf(line: string): string | undefined {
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
    if (position - hashesStart > 6) {
      return undefined;
    }
  }

  const next = line.charAt(position);
  if (position === hashesStart || (next !== '' && next !== ' ' && next !== '\t')) {
    return undefined;
  }
  return line.slice(position);
}

/** `Name: text`, `**Name:** text` or `**Name**: text`, optionally after a list marker. */
function labelOf(line: string): SectionStart | undefined {
  let text = line.trimStart();
  if (text.startsWith('- ') || text.startsWith('* ')) {
    text = text.slice(2).trimStart();
  }

  const colon = text.indexOf(':');
  if (colon < 0) {
    return undefined;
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
