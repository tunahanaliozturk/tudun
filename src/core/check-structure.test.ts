import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { checkStructure } from './check-structure.ts';
import type { TemplatePart } from './triage-verdict.ts';
import type { WorkItem } from './work-item.ts';

const parts: readonly TemplatePart[] = [
  { name: 'Goal', guidance: 'What should be different?' },
  {
    name: 'Acceptance criteria',
    guidance: 'The checks that say it is finished.',
    example: 'Signing in ends on /orders.',
  },
  { name: 'Scope', guidance: 'What is in and out.' },
  { name: 'Affected area', guidance: 'Where the change lands.' },
];

function workItemWithBody(body: string): WorkItem {
  return { id: 'acme/shop#1', source: 'github', title: 'Fix it', body, labels: [], comments: [] };
}

function missingParts(body: string): string[] {
  const verdict = checkStructure(workItemWithBody(body), parts);
  return verdict.kind === 'needsInformation'
    ? verdict.questions.map((question) => question.part)
    : [];
}

const completeWithHeadings = [
  '## Goal',
  'Land on the right page.',
  '## Acceptance criteria',
  '- A test covers it.',
  '## Scope',
  'Only the redirect.',
  '## Affected area',
  'src/web/login.',
].join('\n');

// TRI-2, TRI-3
describe('checkStructure', () => {
  it('is ready when every part is a heading with content', () => {
    assert.deepEqual(checkStructure(workItemWithBody(completeWithHeadings), parts), {
      kind: 'ready',
    });
  });

  it('is ready when every part is a label with text after the colon', () => {
    const body = [
      'Goal: Land on the right page.',
      'Acceptance criteria: A test covers it.',
      'Scope: Only the redirect.',
      'Affected area: src/web.',
    ].join('\n');

    assert.deepEqual(checkStructure(workItemWithBody(body), parts), { kind: 'ready' });
  });

  it('accepts bold labels with the colon inside or outside the bold text', () => {
    const body = [
      '**Goal:** Land on the right page.',
      '**Acceptance criteria**: A test covers it.',
      '**Scope:**',
      'Only the redirect.',
      '**Affected area**:',
      'src/web.',
    ].join('\n');

    assert.deepEqual(checkStructure(workItemWithBody(body), parts), { kind: 'ready' });
  });

  it('accepts labels after a list marker', () => {
    const body = [
      '- Goal: Land on the right page.',
      '* Acceptance criteria: A test covers it.',
      '- **Scope:** Only the redirect.',
      '* **Affected area**: src/web.',
    ].join('\n');

    assert.deepEqual(checkStructure(workItemWithBody(body), parts), { kind: 'ready' });
  });

  it('accepts headings of any level', () => {
    const body = [
      '# Goal',
      'x',
      '### Acceptance criteria',
      'x',
      '#### Scope',
      'x',
      '###### Affected area',
      'x',
    ].join('\n');

    assert.deepEqual(checkStructure(workItemWithBody(body), parts), { kind: 'ready' });
  });

  it('compares names without regard to case, surrounding space or a trailing colon', () => {
    const body = [
      '##   GOAL:  ',
      'x',
      '## acceptance CRITERIA',
      'x',
      'scope : x',
      'AFFECTED AREA: x',
    ].join('\n');

    assert.deepEqual(checkStructure(workItemWithBody(body), parts), { kind: 'ready' });
  });

  it('matches a name that is the first word of the part name', () => {
    const body = [
      '## Goal',
      'x',
      'Acceptance: A test covers it.',
      '## Scope',
      'x',
      '## Affected',
      'src/web.',
    ].join('\n');

    assert.deepEqual(checkStructure(workItemWithBody(body), parts), { kind: 'ready' });
  });

  it('does not match a first word shorter than four characters', () => {
    const shortParts: readonly TemplatePart[] = [{ name: 'Why now', guidance: 'Why.' }];

    const verdict = checkStructure(workItemWithBody('Why: because.'), shortParts);

    assert.equal(verdict.kind, 'needsInformation');
  });

  it('asks about the part that is missing, with its guidance and example', () => {
    const body = completeWithHeadings.replace('## Acceptance criteria\n- A test covers it.\n', '');

    const verdict = checkStructure(workItemWithBody(body), parts);

    assert.deepEqual(verdict, {
      kind: 'needsInformation',
      questions: [
        {
          part: 'Acceptance criteria',
          text: 'There is no "Acceptance criteria" part. The checks that say it is finished.',
          example: 'Signing in ends on /orders.',
        },
      ],
    });
  });

  it('leaves the example out of the question when the part has none', () => {
    const verdict = checkStructure(workItemWithBody('nothing useful'), [
      { name: 'Goal', guidance: 'What should be different?' },
    ]);

    assert.deepEqual(verdict, {
      kind: 'needsInformation',
      questions: [{ part: 'Goal', text: 'There is no "Goal" part. What should be different?' }],
    });
  });

  it('uses only the first sentence as the question when the part has no guidance', () => {
    const verdict = checkStructure(workItemWithBody('nothing'), [{ name: 'Goal', guidance: '' }]);

    assert.deepEqual(verdict, {
      kind: 'needsInformation',
      questions: [{ part: 'Goal', text: 'There is no "Goal" part.' }],
    });
  });

  it('asks one question per missing part, in the order of the template', () => {
    const body = ['## Affected area', 'src/web.', '## Goal', 'x'].join('\n');

    assert.deepEqual(missingParts(body), ['Acceptance criteria', 'Scope']);
  });

  it('treats a heading with only blank lines beneath it as missing', () => {
    const body = [
      '## Goal',
      '',
      '   ',
      '## Acceptance criteria',
      'x',
      '## Scope',
      'x',
      '## Affected area',
      'x',
    ].join('\n');

    assert.deepEqual(missingParts(body), ['Goal']);
  });

  it('treats a label with nothing after the colon and nothing beneath as missing', () => {
    const body = ['Goal:', '', 'Acceptance criteria: x', 'Scope: x', 'Affected area: x'].join('\n');

    assert.deepEqual(missingParts(body), ['Goal']);
  });

  it('counts lines up to the next part as content of the section, including other headings', () => {
    const body = [
      '## Goal',
      '### Why',
      '## Acceptance criteria',
      'x',
      '## Scope',
      'x',
      '## Affected area',
      'x',
    ].join('\n');

    assert.deepEqual(missingParts(body), []);
  });

  it('does not count a heading inside a fenced code block as the start of a section', () => {
    const body = [
      '## Goal',
      'x',
      '```',
      '## Acceptance criteria',
      'looks like a part',
      '```',
      '## Scope',
      'x',
      '## Affected area',
      'x',
    ].join('\n');

    assert.deepEqual(missingParts(body), ['Acceptance criteria']);
  });

  it('counts the lines of a fenced code block as content of the section it is in', () => {
    const body = [
      '## Goal',
      '```',
      'only code',
      '```',
      '## Acceptance criteria',
      'x',
      '## Scope',
      'x',
      '## Affected area',
      'x',
    ].join('\n');

    assert.deepEqual(missingParts(body), []);
  });

  it('reads a body with Windows line endings like one with Unix line endings', () => {
    const windows = completeWithHeadings.replaceAll('\n', '\r\n');

    assert.deepEqual(checkStructure(workItemWithBody(windows), parts), { kind: 'ready' });
  });

  it('is ready when the template has no parts', () => {
    assert.deepEqual(checkStructure(workItemWithBody(''), []), { kind: 'ready' });
  });

  it('asks about every part when the body is empty', () => {
    assert.deepEqual(missingParts(''), ['Goal', 'Acceptance criteria', 'Scope', 'Affected area']);
  });

  // TRI-3
  it('gives the same answer on ten runs over the same input', () => {
    const workItem = workItemWithBody(['## Goal', 'x', '## Scope', 'x'].join('\n'));

    const verdicts = Array.from({ length: 10 }, () => checkStructure(workItem, parts));

    for (const verdict of verdicts) {
      assert.deepEqual(verdict, verdicts[0]);
    }
  });

  it('handles a body of 200,000 lines', () => {
    const body = [
      completeWithHeadings,
      ...Array.from({ length: 200_000 }, (_, index) => `line ${String(index)}`),
    ].join('\n');

    assert.deepEqual(checkStructure(workItemWithBody(body), parts), { kind: 'ready' });
  });

  it('handles a line of 200,000 heading characters', () => {
    const body = `${'#'.repeat(200_000)}\n${completeWithHeadings}`;

    assert.deepEqual(checkStructure(workItemWithBody(body), parts), { kind: 'ready' });
  });

  it('handles a line of 200,000 asterisks', () => {
    const body = `${'*'.repeat(200_000)}\n${completeWithHeadings}\n${'*'.repeat(200_000)}:`;

    assert.deepEqual(checkStructure(workItemWithBody(body), parts), { kind: 'ready' });
  });

  it('handles a line of 200,000 spaces and one heading', () => {
    const body = `${' '.repeat(200_000)}## Goal\n${completeWithHeadings}`;

    assert.deepEqual(checkStructure(workItemWithBody(body), parts), { kind: 'ready' });
  });
});
