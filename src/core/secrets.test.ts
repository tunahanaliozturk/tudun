import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { looksLikeSecret, redactSecrets } from './secrets.ts';

// S-8: every fixture is built in code from an obviously fake filler.
const fakeKeys = {
  'an sk- key': `sk-${'x'.repeat(30)}`,
  'a GitHub personal token': `ghp_${'x'.repeat(36)}`,
  'a GitHub OAuth token': `gho_${'x'.repeat(36)}`,
  'a GitHub server token': `ghs_${'x'.repeat(36)}`,
  'a GitHub fine-grained token': `github_pat_${'x'.repeat(40)}`,
  'a Slack bot token': `xoxb-${'0'.repeat(12)}-${'x'.repeat(12)}`,
  'a Slack user token': `xoxp-${'0'.repeat(12)}-${'x'.repeat(12)}`,
  'a Slack app token': `xoxa-${'0'.repeat(12)}-${'x'.repeat(12)}`,
  'an AWS access key id': `AKIA${'X'.repeat(16)}`,
  'a private key header': '-----BEGIN RSA PRIVATE KEY-----',
  'a long mixed token': 'a1'.repeat(25),
};

const ordinaryValues = [
  'tudun',
  'owner/name',
  'docs/standards/code.md',
  'C:\\Users\\someone\\Documents\\notes\\vault',
  '/home/someone/projects/tudun/docs/standards/code.md',
  '/home/someone1/projects2026/some-long-repository-directory/notes',
  'claude-sonnet-4-5',
  'task-force-management-committee-notes',
  '../notes/personal-knowledge-base-vault-2026',
  'tunahanaliozturk/portfolio-design-system-components-v2',
  'handle-payment-retry-for-2026-q3-billing-cycle',
  'a'.repeat(60),
  '1234567890'.repeat(6),
];

describe('looksLikeSecret', () => {
  for (const [name, value] of Object.entries(fakeKeys)) {
    it(`recognises ${name}`, () => {
      assert.equal(looksLikeSecret(value), true);
    });
  }

  it('recognises a key that sits inside a longer text', () => {
    assert.equal(looksLikeSecret(`use ${fakeKeys['an AWS access key id']} here`), true);
  });

  for (const value of ordinaryValues) {
    it(`accepts the ordinary value ${value.slice(0, 40)}`, () => {
      assert.equal(looksLikeSecret(value), false);
    });
  }

  it('does not mistake a short sk- word for a key', () => {
    assert.equal(looksLikeSecret('sk-short'), false);
  });
});

describe('redactSecrets', () => {
  // S-7
  it('replaces a secret and leaves the text around it', () => {
    const token = fakeKeys['a GitHub personal token'];

    const result = redactSecrets(`push failed with ${token}, retrying`);

    assert.equal(result, 'push failed with [redacted], retrying');
  });

  it('replaces every secret in a text', () => {
    const text = `${fakeKeys['an sk- key']} and ${fakeKeys['a long mixed token']}`;

    const result = redactSecrets(text);

    assert.equal(result, '[redacted] and [redacted]');
  });

  it('replaces a private key header', () => {
    const result = redactSecrets(`key: ${fakeKeys['a private key header']}`);

    assert.equal(result, 'key: [redacted]');
  });

  it('leaves a text without secrets unchanged', () => {
    const text = 'Open docs/standards/code.md and read the tudun notes.';

    assert.equal(redactSecrets(text), text);
  });
});
