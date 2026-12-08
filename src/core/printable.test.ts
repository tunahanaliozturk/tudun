import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { toPrintableLine } from './printable.ts';

describe('toPrintableLine', () => {
  it('leaves ordinary text as it is', () => {
    assert.equal(toPrintableLine('Fix the login redirect'), 'Fix the login redirect');
  });

  // S-1
  it('replaces terminal escape sequences so a title cannot control the terminal', () => {
    assert.equal(toPrintableLine('Fix\u001b[2Jit'), 'Fix [2Jit');
  });

  // S-1
  it('joins several lines into one so a title cannot fake a line of output', () => {
    assert.equal(
      toPrintableLine('Fix it\r\nCould not read: nothing'),
      'Fix it Could not read: nothing',
    );
  });

  // S-1
  it('replaces invisible characters that reverse the direction of text', () => {
    assert.equal(toPrintableLine('safe‮evil'), 'safe evil');
  });

  // S-7
  it('redacts a secret-shaped value', () => {
    const fakeToken = `ghp_${'x'.repeat(36)}`;

    assert.equal(toPrintableLine(`token ${fakeToken} leaked`), 'token [redacted] leaked');
  });

  it('cuts a very long line and marks the cut', () => {
    const printable = toPrintableLine('word '.repeat(100));

    assert.equal(printable.length, 200);
    assert.ok(printable.endsWith('…'));
  });
});
