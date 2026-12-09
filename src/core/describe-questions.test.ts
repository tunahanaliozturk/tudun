import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { describeQuestions } from './describe-questions.ts';

// TRI-6
describe('describeQuestions', () => {
  it('writes one question with the singular wording', () => {
    const text = describeQuestions([
      { part: 'Scope', text: 'There is no "Scope" part. What is in.' },
    ]);

    assert.equal(
      text,
      [
        'This is not ready to build yet. 1 thing is missing:',
        '',
        '1. **Scope**: There is no "Scope" part. What is in.',
        '',
        'Edit the item to add it. tudun reads it again on its next run and will not ask twice.',
      ].join('\n'),
    );
  });

  it('numbers several questions and uses the plural wording', () => {
    const text = describeQuestions([
      { part: 'Acceptance criteria', text: 'There is no "Acceptance criteria" part. The checks.' },
      { part: 'Affected area', text: 'There is no "Affected area" part. Where it lands.' },
    ]);

    assert.equal(
      text,
      [
        'This is not ready to build yet. 2 things are missing:',
        '',
        '1. **Acceptance criteria**: There is no "Acceptance criteria" part. The checks.',
        '2. **Affected area**: There is no "Affected area" part. Where it lands.',
        '',
        'Edit the item to add them. tudun reads it again on its next run and will not ask twice.',
      ].join('\n'),
    );
  });

  it('adds the example after the question text when the question has one', () => {
    const text = describeQuestions([
      { part: 'Goal', text: 'There is no "Goal" part. Why.', example: 'Faster sign-in.' },
    ]);

    assert.match(
      text,
      /^1\. \*\*Goal\*\*: There is no "Goal" part\. Why\. For example: Faster sign-in\.$/m,
    );
  });

  it('adds no example wording when the question has none', () => {
    const text = describeQuestions([{ part: 'Goal', text: 'There is no "Goal" part. Why.' }]);

    assert.doesNotMatch(text, /For example/);
  });

  it('does not end with a newline', () => {
    const text = describeQuestions([{ part: 'Goal', text: 'There is no "Goal" part.' }]);

    assert.equal(text.endsWith('\n'), false);
  });
});
