import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseTicketTemplate } from './ticket-template.ts';

describe('parseTicketTemplate', () => {
  // TRI-10
  it('returns one part per level-2 heading, in the order of the template', () => {
    const markdown = [
      '# What a good work item contains',
      '',
      'Intro text that belongs to no part.',
      '',
      '## Goal',
      'What should be different?',
      '',
      '## Scope',
      'What is in.',
    ].join('\n');

    const parts = parseTicketTemplate(markdown);

    assert.deepEqual(parts, [
      { name: 'Goal', guidance: 'What should be different?' },
      { name: 'Scope', guidance: 'What is in.' },
    ]);
  });

  it('ignores the text before the first level-2 heading', () => {
    const markdown = 'Copy this list.\n\n## Goal\nWhy it matters.\n';

    const parts = parseTicketTemplate(markdown);

    assert.deepEqual(parts, [{ name: 'Goal', guidance: 'Why it matters.' }]);
  });

  it('joins the paragraphs of a part with one space', () => {
    const markdown = '## Scope\nWhat is in.\n\nWhat is out,\nso nobody guesses.\n';

    const parts = parseTicketTemplate(markdown);

    assert.deepEqual(parts, [
      { name: 'Scope', guidance: 'What is in. What is out, so nobody guesses.' },
    ]);
  });

  it('leaves out the lines of the guidance that start with a quote marker', () => {
    const markdown =
      '## Goal\n> A note for the template author.\nWhat should be different?\n> Another note.\n';

    const parts = parseTicketTemplate(markdown);

    assert.deepEqual(parts, [{ name: 'Goal', guidance: 'What should be different?' }]);
  });

  // TRI-6
  it('takes the rest of an Example line as the example and keeps it out of the guidance', () => {
    const markdown =
      '## Acceptance criteria\nThe checks that say it is finished.\nExample:   Signing in ends on /orders.  \n';

    const parts = parseTicketTemplate(markdown);

    assert.deepEqual(parts, [
      {
        name: 'Acceptance criteria',
        guidance: 'The checks that say it is finished.',
        example: 'Signing in ends on /orders.',
      },
    ]);
  });

  it('recognises the Example label without regard to case', () => {
    const markdown = '## Goal\nWhy.\nEXAMPLE: Faster sign-in.\n';

    const parts = parseTicketTemplate(markdown);

    assert.equal(parts[0]?.example, 'Faster sign-in.');
  });

  it('omits the example property when the part has no Example line', () => {
    const markdown = '## Goal\nWhy.\n';

    const parts = parseTicketTemplate(markdown);

    assert.equal(Object.hasOwn(parts[0] ?? {}, 'example'), false);
  });

  // SRC-8
  it('leaves out the Target repository part without regard to case', () => {
    const markdown =
      '## Goal\nWhy.\n\n## TARGET REPOSITORY\nThe repository as `owner/name`.\n\n## Scope\nWhat is in.\n';

    const parts = parseTicketTemplate(markdown);

    assert.deepEqual(
      parts.map((part) => part.name),
      ['Goal', 'Scope'],
    );
  });

  it('keeps deeper headings as text of the part they are under', () => {
    const markdown = '## Scope\nWhat is in.\n### Out\nWhat is out.\n';

    const parts = parseTicketTemplate(markdown);

    assert.deepEqual(parts, [{ name: 'Scope', guidance: 'What is in. ### Out What is out.' }]);
  });

  it('reads a template with Windows line endings the same as one with Unix line endings', () => {
    const unix = '## Goal\nWhy.\nExample: Faster.\n\n## Scope\nWhat is in.\n';
    const windows = unix.replaceAll('\n', '\r\n');

    assert.deepEqual(parseTicketTemplate(windows), parseTicketTemplate(unix));
  });

  it('returns no parts for a template without a level-2 heading', () => {
    const markdown = '# Title\n\nJust text.\n### Not level two\n';

    const parts = parseTicketTemplate(markdown);

    assert.deepEqual(parts, []);
  });
});
