import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { checkStructure } from './check-structure.ts';
import { parseTicketTemplate } from './ticket-template.ts';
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

function missingParts(body: string, templateParts: readonly TemplatePart[] = parts): string[] {
  const verdict = checkStructure(workItemWithBody(body), templateParts);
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

  describe('placeholder text', () => {
    const allParts = ['Goal', 'Acceptance criteria', 'Scope', 'Affected area'];

    it('treats an empty GitHub issue form as missing every part', () => {
      const body = allParts.map((name) => `### ${name}\n\n_No response_`).join('\n\n');

      assert.deepEqual(missingParts(body), allParts);
    });

    it('reads _No response_ in any case, with surrounding space', () => {
      const body = ['## Goal', '  _no RESPONSE_  ', '## Scope', 'x'].join('\n');

      assert.deepEqual(missingParts(body), ['Goal', 'Acceptance criteria', 'Affected area']);
    });

    it('treats headings with only an HTML comment beneath as missing', () => {
      const body = allParts.map((name) => `## ${name}\n<!-- describe the goal -->`).join('\n');

      assert.deepEqual(missingParts(body), allParts);
    });

    it('treats every line inside a multi-line HTML comment as not content', () => {
      const body = [
        '## Goal',
        '<!--',
        'say what you want',
        'in detail',
        '-->',
        '## Scope',
        'x',
      ].join('\n');

      assert.deepEqual(missingParts(body), ['Goal', 'Acceptance criteria', 'Affected area']);
    });

    it('counts text after a closed HTML comment as content', () => {
      const body = ['## Goal', '<!-- hint -->', 'Land on the page.'].join('\n');

      assert.equal(missingParts(body).includes('Goal'), false);
    });

    it('does not read a heading inside an HTML comment as the start of a section', () => {
      const body = ['## Goal', 'x', '<!--', '## Scope', 'text', '-->'].join('\n');

      assert.equal(missingParts(body).includes('Scope'), true);
    });

    it('treats the ticket template pasted unchanged as missing every part', () => {
      const template = readFileSync(
        new URL('../../templates/ticket-template.md', import.meta.url),
        'utf8',
      );

      assert.deepEqual(missingParts(template, parseTicketTemplate(template)), allParts);
    });

    it('treats the template pasted unchanged with Windows line endings as missing every part', () => {
      const template = readFileSync(
        new URL('../../templates/ticket-template.md', import.meta.url),
        'utf8',
      ).replaceAll('\n', '\r\n');

      assert.deepEqual(missingParts(template, parseTicketTemplate(template)), allParts);
    });

    it('treats the guidance, one sentence of it, or the example as not content', () => {
      const body = [
        '## Goal',
        'What should be different?',
        '## Acceptance criteria',
        'THE checks   that say it is finished.',
        '## Scope',
        'Example: Signing in ends on /orders.',
        '## Affected area',
        'Where the change lands.',
      ].join('\n');

      assert.deepEqual(missingParts(body), ['Goal', 'Acceptance criteria', 'Affected area']);
    });

    it('treats a sentence of a longer guidance as not content', () => {
      const twoSentences: readonly TemplatePart[] = [
        { name: 'Goal', guidance: 'What should change? Say why it matters.', example: 'A. B.' },
      ];

      const verdict = checkStructure(
        workItemWithBody('## Goal\nSay why it matters.\nB.'),
        twoSentences,
      );

      assert.equal(verdict.kind, 'needsInformation');
    });

    it('treats a line starting with > as not content', () => {
      const body = ['## Goal', '> To answer: what should change?'].join('\n');

      assert.equal(missingParts(body).includes('Goal'), true);
    });

    it('treats a label whose text is the guidance as missing', () => {
      const body = ['Goal: What should be different?', 'Scope: x'].join('\n');

      assert.equal(missingParts(body).includes('Goal'), true);
    });

    it('does not let a part use the guidance of another part as content', () => {
      const body = ['## Goal', 'Where the change lands.'].join('\n');

      assert.equal(missingParts(body).includes('Goal'), false);
    });

    it('does not count the text under an unnamed heading of the same level as content', () => {
      const body = [
        '## Goal',
        'x',
        '## Acceptance criteria',
        'x',
        '## Scope',
        'x',
        '## Affected area',
        '## Target repository',
        'acme/shop',
      ].join('\n');

      assert.deepEqual(missingParts(body), ['Affected area']);
    });
  });

  describe('code fences', () => {
    it('closes a four-backtick fence only with at least four backticks', () => {
      const body = [
        '## Goal',
        'x',
        '````markdown',
        '```',
        '## Acceptance criteria',
        'pasted example',
        '```',
        '````',
        '## Scope',
        'x',
        '## Affected area',
        'x',
      ].join('\n');

      assert.deepEqual(missingParts(body), ['Acceptance criteria']);
    });

    it('closes a tilde fence only with tildes', () => {
      const body = [
        '## Goal',
        'x',
        '~~~',
        '```',
        '## Acceptance criteria',
        'text',
        '~~~',
        '## Scope',
        'x',
        '## Affected area',
        'x',
      ].join('\n');

      assert.deepEqual(missingParts(body), ['Acceptance criteria']);
    });

    it('closes a fence with a longer run of the same character', () => {
      const body = [
        '## Goal',
        '```',
        'code',
        '`````',
        '## Acceptance criteria',
        'x',
        '## Scope',
        'x',
        '## Affected area',
        'x',
      ].join('\n');

      assert.deepEqual(missingParts(body), []);
    });
  });

  describe('common heading shapes', () => {
    const rest = ['## Acceptance criteria', 'x', '## Scope', 'x', '## Affected area', 'x'];

    it('reads the text after a colon in a heading as content', () => {
      const body = ['## Goal: make login fast', ...rest].join('\n');

      assert.deepEqual(missingParts(body), []);
    });

    it('treats a heading with a colon and no text after it as an empty part', () => {
      const body = ['## Goal:', ...rest].join('\n');

      assert.deepEqual(missingParts(body), ['Goal']);
    });

    it('starts a section at a bold line with no colon', () => {
      const body = [
        '**Goal**',
        'Make login fast.',
        '**Acceptance criteria**',
        'x',
        '**Scope**',
        'x',
        '- **Affected area**',
        'x',
      ].join('\n');

      assert.deepEqual(missingParts(body), []);
    });

    it('treats a bold line with no colon and nothing beneath as missing', () => {
      const body = ['**Goal**', '', ...rest].join('\n');

      assert.deepEqual(missingParts(body), ['Goal']);
    });

    it('starts a section at a setext heading underlined with equals signs or dashes', () => {
      const body = [
        'Goal',
        '====',
        'Make login fast.',
        'Acceptance criteria',
        '-------',
        'x',
        'Scope',
        '=',
        'x',
        'Affected area',
        '---',
        'x',
      ].join('\n');

      assert.deepEqual(missingParts(body), []);
    });

    it('treats a setext heading with nothing beneath as missing', () => {
      const body = ['Goal', '===', ...rest].join('\n');

      assert.deepEqual(missingParts(body), ['Goal']);
    });

    it('does not read an underline as content', () => {
      const body = ['Goal', '---', 'Acceptance criteria', '---', 'x'].join('\n');

      assert.equal(missingParts(body).includes('Goal'), true);
    });
  });
});
