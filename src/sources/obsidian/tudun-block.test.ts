import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseTasks } from './parse-tasks.ts';
import { replaceTudunBlock } from './tudun-block.ts';

function insert(note: string, text: string): string {
  const [task] = parseTasks(note, 'tudun');
  if (task === undefined) {
    assert.fail('expected the note to hold a task');
  }
  return replaceTudunBlock(note, task, text);
}

describe('replaceTudunBlock', () => {
  // SRC-11
  it('starts the block with the tudun mark and quotes every further line, a blank one as a bare quote mark', () => {
    const note = insert('- [ ] #tudun Fix it\n', 'First line.\n\nThird line.\n');

    assert.equal(
      note,
      '- [ ] #tudun Fix it\n    > **tudun:** First line.\n    >\n    > Third line.\n',
    );
  });

  it('uses the line ending the note uses', () => {
    const note = insert('- [ ] #tudun Fix it\r\n  body\r\n', 'One.\nTwo.');

    assert.equal(note, '- [ ] #tudun Fix it\r\n  body\r\n  > **tudun:** One.\r\n  > Two.\r\n');
  });

  it('takes out the earlier block and leaves a user quote where it is', () => {
    const note = insert(
      '- [ ] #tudun Fix it\n  > my quote\n  text\n  > **tudun:** Old.\n  > old more\n',
      'New.',
    );

    assert.equal(note, '- [ ] #tudun Fix it\n  > my quote\n  text\n  > **tudun:** New.\n');
  });
});
