import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findForbiddenCalls } from './check-forbidden-calls.mjs';

// The samples are put together from pieces so that this file does not itself
// contain what the gate looks for.
const merge = 'mer' + 'ge';

describe('findForbiddenCalls', () => {
  // C-27
  it('finds a merge written as a command line', () => {
    assert.equal(findForbiddenCalls(`run("gh pr ${merge} 12")`).length, 1);
  });

  // C-27: this is the form the code base itself would use (S-2).
  it('finds a merge written as an argument array', () => {
    assert.equal(findForbiddenCalls(`['pr', '${merge}', '--squash']`).length, 1);
  });

  it('finds a merge whose arguments are on separate lines, and names the line', () => {
    const findings = findForbiddenCalls(`const x = [\n  'pr',\n  "${merge}",\n];`);

    assert.equal(findings.length, 1);
    assert.match(findings[0], /^2: /);
  });

  it('finds the auto-merge and API forms', () => {
    const text = `enablePullRequestAuto${'Merge'}\n/pulls/12/${merge}\n--auto-${merge}`;

    assert.equal(findForbiddenCalls(text).length, 3);
  });

  it('finds nothing in code that only lists and comments', () => {
    assert.deepEqual(findForbiddenCalls(`['issue', 'list', '--repo', repository]`), []);
  });
});
