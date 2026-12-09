import type { Question } from './triage-verdict.ts';

/** The Markdown tudun writes to the source for a work item that needs more information (TRI-6). */
export function describeQuestions(questions: readonly Question[]): string {
  const isSingle = questions.length === 1;
  const count = isSingle ? '1 thing is missing' : `${String(questions.length)} things are missing`;

  return [
    `This is not ready to build yet. ${count}:`,
    '',
    ...questions.map(
      (question, index) =>
        `${String(index + 1)}. **${question.part}**: ${describeQuestion(question)}`,
    ),
    '',
    `Edit the item to ${isSingle ? 'add it' : 'add them'}. tudun reads it again on its next run and will not ask twice.`,
  ].join('\n');
}

function describeQuestion(question: Question): string {
  return question.example === undefined
    ? question.text
    : `${question.text} For example: ${question.example}`;
}
