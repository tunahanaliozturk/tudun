import type { TemplatePart } from './triage-verdict.ts';

/**
 * The template part that asks for the repository. It is not a part of the
 * structure check: a work item's repository is checked elsewhere (SRC-8), from
 * where the item came from, so asking the author for it here would be a second,
 * different answer to the same question.
 */
export const targetRepositoryPartName = 'Target repository';

const partHeadingPrefix = '## ';
const exampleLabel = 'example:';

/**
 * Reads the ticket template into its parts (TRI-10). Each level-2 heading
 * starts a part. Text before the first one, and the part that asks for the
 * target repository, are left out.
 */
export function parseTicketTemplate(markdown: string): TemplatePart[] {
  const parts: TemplatePart[] = [];
  let currentName: string | undefined;
  let currentLines: string[] = [];

  function finishPart(): void {
    if (currentName !== undefined && !isTargetRepository(currentName)) {
      parts.push(toPart(currentName, currentLines));
    }
  }

  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith(partHeadingPrefix)) {
      finishPart();
      currentName = line.slice(partHeadingPrefix.length).trim();
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }
  finishPart();

  return parts;
}

function isTargetRepository(name: string): boolean {
  return name.toLowerCase() === targetRepositoryPartName.toLowerCase();
}

function toPart(name: string, lines: readonly string[]): TemplatePart {
  const guidanceLines: string[] = [];
  let example: string | undefined;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('>')) {
      continue;
    }
    if (trimmed.toLowerCase().startsWith(exampleLabel)) {
      example ??= trimmed.slice(exampleLabel.length).trim();
      continue;
    }
    guidanceLines.push(trimmed);
  }

  const guidance = guidanceLines.join(' ');
  return example === undefined || example === '' ? { name, guidance } : { name, guidance, example };
}
