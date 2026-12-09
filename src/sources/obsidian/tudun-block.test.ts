import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseTasks } from './parse-tasks.ts';
import { removeTudunBlock, replaceTudunBlock } from './tudun-block.ts';

function firstTaskOf(note: string) {
  const [task] = parseTasks(note, 'tudun');
  if (task === undefined) {
    assert.fail('expected the note to hold a task');
  }
  return task;
}

function insert(note: string, text: string): string {
  return replaceTudunBlock(note, firstTaskOf(note), text);
}

describe('replaceTudunBlock', () => {
  // SRC-11
  it('starts the block with the tudun mark, quotes every further line and ends it with the end marker', () => {
    const note = insert('- [ ] #tudun Fix it\n', 'First line.\n\nThird line.\n');

    assert.equal(
      note,
      '- [ ] #tudun Fix it\n    > **tudun:** First line.\n    >\n    > Third line.\n    > <!-- /tudun -->\n',
    );
  });

  it('uses the line ending the note uses', () => {
    const note = insert('- [ ] #tudun Fix it\r\n  body\r\n', 'One.\nTwo.');

    assert.equal(
      note,
      '- [ ] #tudun Fix it\r\n  body\r\n  > **tudun:** One.\r\n  > Two.\r\n  > <!-- /tudun -->\r\n',
    );
  });

  it('takes out the earlier block and leaves a user quote where it is', () => {
    const note = insert(
      '- [ ] #tudun Fix it\n  > my quote\n  text\n  > **tudun:** Old.\n  > old more\n  > <!-- /tudun -->\n',
      'New.',
    );

    assert.equal(
      note,
      '- [ ] #tudun Fix it\n  > my quote\n  text\n  > **tudun:** New.\n  > <!-- /tudun -->\n',
    );
  });

  it('keeps a quote the user wrote directly beneath the end marker, byte for byte', () => {
    const note = insert(
      '- [ ] #tudun Fix it\n  > **tudun:** Old.\n  > <!-- /tudun -->\n  > my own quote\n',
      'New.',
    );

    assert.equal(
      note,
      '- [ ] #tudun Fix it\n  > my own quote\n  > **tudun:** New.\n  > <!-- /tudun -->\n',
    );
  });

  it('does not let a line of the text end the block early', () => {
    const note = insert('- [ ] #tudun Fix it\n', 'One.\n<!-- /tudun -->\nTwo.');

    assert.equal(parseTasks(note, 'tudun').length, 1);
    assert.equal(firstTaskOf(note).tudunBlock?.lastLine, 5);
  });
});

describe('removeTudunBlock', () => {
  it('takes out only the block', () => {
    const note =
      '- [ ] #tudun Fix it\n    Goal: one.\n    > **tudun:** Old.\n    > <!-- /tudun -->\n- [ ] Next\n';

    assert.equal(
      removeTudunBlock(note, firstTaskOf(note)),
      '- [ ] #tudun Fix it\n    Goal: one.\n- [ ] Next\n',
    );
  });
});
