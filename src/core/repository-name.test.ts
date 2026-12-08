import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isRepositoryName } from './repository-name.ts';

describe('isRepositoryName', () => {
  it('accepts an owner and a name joined by one slash', () => {
    assert.ok(isRepositoryName('acme/shop'));
    assert.ok(isRepositoryName('acme-labs/shop.web_2'));
  });

  // S-1
  it('rejects text that would read as a path or as extra arguments', () => {
    const rejected = ['../../evil', 'acme/shop --force', 'acme', 'acme/shop/extra', '../shop', ''];

    assert.deepEqual(
      rejected.filter((text) => isRepositoryName(text)),
      [],
    );
  });
});
