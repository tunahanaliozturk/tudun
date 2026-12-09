import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { assessRisk } from './assess-risk.ts';
import { defaultRiskRules } from './configuration.ts';
import type { RiskRules } from './configuration.ts';
import type { WorkItem } from './work-item.ts';

function workItem(overrides: Partial<WorkItem> = {}): WorkItem {
  return {
    id: 'acme/shop#1',
    source: 'github',
    title: 'Fix the cart total',
    body: 'Round to cents.',
    labels: ['bug'],
    comments: [],
    ...overrides,
  };
}

const rules: RiskRules = {
  highPaths: ['**/auth/**', '.github/**'],
  highLabels: ['security', 'Payments'],
};

// PLN-8, PLN-9
describe('assessRisk', () => {
  it('rates an ordinary item normal with no reasons', () => {
    assert.deepEqual(assessRisk(workItem(), rules), { riskClass: 'normal', reasons: [] });
  });

  it('rates an item high when it carries a high-risk label, ignoring case', () => {
    const assessment = assessRisk(workItem({ labels: ['bug', 'SECURITY'] }), rules);

    assert.deepEqual(assessment, {
      riskClass: 'high',
      reasons: ['It carries the label "SECURITY".'],
    });
  });

  it('matches a configured label written in capitals against a lower-case label', () => {
    const assessment = assessRisk(workItem({ labels: ['payments'] }), rules);

    assert.equal(assessment.riskClass, 'high');
  });

  it('rates an item high when its body names a path that matches a pattern', () => {
    const assessment = assessRisk(
      workItem({ body: 'The bug is in src/auth/login.ts, near the top.' }),
      rules,
    );

    assert.deepEqual(assessment, {
      riskClass: 'high',
      reasons: ['It names the path src/auth/login.ts, which matches **/auth/**.'],
    });
  });

  it('finds a path named in the title', () => {
    const assessment = assessRisk(workItem({ title: 'Edit .github/workflows/ci.yml' }), rules);

    assert.deepEqual(assessment.reasons, [
      'It names the path .github/workflows/ci.yml, which matches .github/**.',
    ]);
  });

  it('matches a folder named without a trailing slash', () => {
    const assessment = assessRisk(
      workItem({ body: 'Everything under src/auth needs a look.' }),
      rules,
    );

    assert.deepEqual(assessment.reasons, ['It names the path src/auth, which matches **/auth/**.']);
  });

  // PLN-9
  describe('links', () => {
    it('reads the path of a GitHub file link without owner, repository and branch', () => {
      const assessment = assessRisk(
        workItem({ body: 'See https://github.com/acme/shop/blob/main/src/auth/login.ts now.' }),
        rules,
      );

      assert.deepEqual(assessment, {
        riskClass: 'high',
        reasons: ['It names the path src/auth/login.ts, which matches **/auth/**.'],
      });
    });

    for (const kind of ['tree', 'raw', 'blame', 'edit']) {
      it(`reads a GitHub ${kind} link like a blob link`, () => {
        const assessment = assessRisk(
          workItem({ body: `https://github.com/acme/shop/${kind}/v1.2/src/auth/login.ts` }),
          rules,
        );

        assert.deepEqual(assessment.reasons, [
          'It names the path src/auth/login.ts, which matches **/auth/**.',
        ]);
      });
    }

    it('drops the query and the fragment of a link', () => {
      const assessment = assessRisk(
        workItem({
          body: 'https://github.com/acme/shop/blob/main/src/auth/login.ts?plain=1#L10-L20',
        }),
        rules,
      );

      assert.deepEqual(assessment.reasons, [
        'It names the path src/auth/login.ts, which matches **/auth/**.',
      ]);
    });

    it('keeps the path of a link that is not a GitHub file link', () => {
      const assessment = assessRisk(
        workItem({ body: 'See https://example.test/src/auth/login.ts for details.' }),
        rules,
      );

      assert.deepEqual(assessment.reasons, [
        'It names the path src/auth/login.ts, which matches **/auth/**.',
      ]);
    });

    it('does not match the owner or the repository name of a link', () => {
      const assessment = assessRisk(
        workItem({ body: 'https://github.com/auth/auth/blob/main/README.md' }),
        rules,
      );

      assert.deepEqual(assessment, { riskClass: 'normal', reasons: [] });
    });

    it('ignores a link with no path', () => {
      const assessment = assessRisk(
        workItem({
          body: 'https://example.test and https://example.test/ and https://auth.test/?a=b',
        }),
        { highPaths: ['**'], highLabels: [] },
      );

      assert.deepEqual(assessment, { riskClass: 'normal', reasons: [] });
    });

    it('reads a link in a Markdown link and ends it at the closing bracket', () => {
      const assessment = assessRisk(
        workItem({ body: '[login](https://github.com/acme/shop/blob/main/src/auth/login.ts).' }),
        rules,
      );

      assert.deepEqual(assessment.reasons, [
        'It names the path src/auth/login.ts, which matches **/auth/**.',
      ]);
    });
  });

  it('removes a leading slash before matching', () => {
    const assessment = assessRisk(
      workItem({ body: 'Edit /.github/workflows/ci.yml today' }),
      rules,
    );

    assert.equal(assessment.riskClass, 'high');
    assert.equal(assessment.reasons.length, 1);
  });

  it('ignores case when matching a path against a pattern and shows both as written', () => {
    const assessment = assessRisk(workItem({ body: 'Look at Src/AUTH/Login.ts' }), {
      highPaths: ['**/Auth/**'],
      highLabels: [],
    });

    assert.deepEqual(assessment.reasons, [
      'It names the path Src/AUTH/Login.ts, which matches **/Auth/**.',
    ]);
  });

  it('reads a Windows path with backslashes', () => {
    const assessment = assessRisk(workItem({ body: 'It is in src\\auth\\login.ts.' }), rules);

    assert.deepEqual(assessment.reasons, [
      'It names the path src/auth/login.ts, which matches **/auth/**.',
    ]);
  });

  it('drops a leading ./ and trailing punctuation from a path', () => {
    const assessment = assessRisk(
      workItem({ body: 'Look at (./src/auth/login.ts)! Really: ./src/auth/login.ts?' }),
      rules,
    );

    assert.deepEqual(assessment.reasons, [
      'It names the path src/auth/login.ts, which matches **/auth/**.',
    ]);
  });

  it('finds a path in backticks and quotes', () => {
    const assessment = assessRisk(
      workItem({ body: 'Change `src/auth/token.ts` and "src/auth/session.ts".' }),
      rules,
    );

    assert.deepEqual(assessment.reasons, [
      'It names the path src/auth/token.ts, which matches **/auth/**.',
      'It names the path src/auth/session.ts, which matches **/auth/**.',
    ]);
  });

  it('does not match a folder whose name only starts like the pattern', () => {
    const assessment = assessRisk(workItem({ body: 'Touch src/authentication/page.ts.' }), rules);

    assert.equal(assessment.riskClass, 'normal');
  });

  it('reports a path named twice once', () => {
    const assessment = assessRisk(
      workItem({
        title: 'src/auth/login.ts',
        body: 'Again src/auth/login.ts and src/auth/login.ts.',
      }),
      rules,
    );

    assert.equal(assessment.reasons.length, 1);
  });

  it('reports a label that appears twice once', () => {
    const assessment = assessRisk(workItem({ labels: ['security', 'Security'] }), rules);

    assert.equal(assessment.reasons.length, 1);
  });

  it('reports a path once for each pattern it matches', () => {
    const twoPatterns: RiskRules = { highPaths: ['**/auth/**', 'src/**'], highLabels: [] };

    const assessment = assessRisk(workItem({ body: 'src/auth/login.ts' }), twoPatterns);

    assert.deepEqual(assessment.reasons, [
      'It names the path src/auth/login.ts, which matches **/auth/**.',
      'It names the path src/auth/login.ts, which matches src/**.',
    ]);
  });

  it('lists the labels first and then the paths in the order they appear', () => {
    const assessment = assessRisk(
      workItem({
        labels: ['security'],
        title: 'src/auth/b.ts',
        body: '.github/ci.yml and src/auth/a.ts',
      }),
      rules,
    );

    assert.deepEqual(assessment.reasons, [
      'It carries the label "security".',
      'It names the path src/auth/b.ts, which matches **/auth/**.',
      'It names the path .github/ci.yml, which matches .github/**.',
      'It names the path src/auth/a.ts, which matches **/auth/**.',
    ]);
  });

  it('skips a pattern that matchesGlob cannot read and still applies the others', () => {
    const withBrokenPattern: RiskRules = { highPaths: ['[', '**/auth/**'], highLabels: [] };

    const assessment = assessRisk(workItem({ body: 'src/auth/login.ts' }), withBrokenPattern);

    assert.deepEqual(assessment.reasons, [
      'It names the path src/auth/login.ts, which matches **/auth/**.',
    ]);
  });

  it('skips a token longer than 300 characters', () => {
    const longPath = `src/auth/${'a'.repeat(300)}.ts`;

    const assessment = assessRisk(workItem({ body: longPath }), rules);

    assert.equal(assessment.riskClass, 'normal');
  });

  it('rates the default rules high for a migrations folder', () => {
    const assessment = assessRisk(
      workItem({ body: 'Add db/migrations/0042_orders.sql' }),
      defaultRiskRules,
    );

    assert.equal(assessment.riskClass, 'high');
  });

  it('rates an item normal when the rules are empty', () => {
    const assessment = assessRisk(workItem({ labels: ['security'], body: 'src/auth/login.ts' }), {
      highPaths: [],
      highLabels: [],
    });

    assert.equal(assessment.riskClass, 'normal');
  });

  it('handles a body of 200,000 words', () => {
    const body = Array.from({ length: 200_000 }, (_, index) => `word${String(index)}`).join(' ');

    const assessment = assessRisk(workItem({ body }), rules);

    assert.equal(assessment.riskClass, 'normal');
  });

  it('handles a body that is one 200,000-character token', () => {
    const assessment = assessRisk(workItem({ body: 'a/'.repeat(100_000) }), rules);

    assert.equal(assessment.riskClass, 'normal');
  });
});
