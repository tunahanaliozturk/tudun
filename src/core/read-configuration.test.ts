import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { defaultConfiguration, defaultStandardsPaths } from './configuration.ts';
import { readConfiguration } from './read-configuration.ts';
import type { ConfigurationProblem } from './read-configuration.ts';

function lines(...text: string[]): string {
  return text.join('\n') + '\n';
}

function problemsOf(yamlText: string): readonly ConfigurationProblem[] {
  const result = readConfiguration(yamlText);
  assert.equal(result.kind, 'invalid');
  return result.problems;
}

describe('readConfiguration', () => {
  // STD-9
  it('gives the defaults for an empty file', () => {
    assert.deepEqual(readConfiguration(''), { kind: 'valid', configuration: defaultConfiguration });
  });

  it('gives the defaults for a file that holds only comments', () => {
    const result = readConfiguration('# nothing here yet\n');

    assert.deepEqual(result, { kind: 'valid', configuration: defaultConfiguration });
  });

  // STD-8
  it('maps every field of a full valid file', () => {
    const yamlText = lines(
      'sources:',
      '  obsidian:',
      '    vault: ../my-vault',
      '    tag: work',
      '  github:',
      '    repositories: [owner/name, other-owner/other.name]',
      '    label: ready',
      'default_repository: owner/name',
      'roles:',
      '  triage: { runner: claude, model: haiku }',
      '  developer: { runner: claude }',
      '  reviewer: { runner: codex }',
      'output: notify',
      'plan_approval: risky',
      'standards:',
      '  code: docs/eng/code.md',
    );

    const result = readConfiguration(yamlText);

    assert.deepEqual(result, {
      kind: 'valid',
      configuration: {
        sources: {
          obsidian: { vault: '../my-vault', tag: 'work' },
          github: { repositories: ['owner/name', 'other-owner/other.name'], label: 'ready' },
        },
        defaultRepository: 'owner/name',
        roles: {
          triage: { runner: 'claude', model: 'haiku' },
          developer: { runner: 'claude' },
          reviewer: { runner: 'codex' },
        },
        output: 'notify',
        planApproval: 'risky',
        standards: { ...defaultStandardsPaths, code: 'docs/eng/code.md' },
      },
    });
  });

  // STD-9
  it('uses the default marker when a source names no tag or label', () => {
    const yamlText = lines(
      'sources:',
      '  obsidian:',
      '    vault: notes',
      '  github:',
      '    repositories: [owner/name]',
    );

    const result = readConfiguration(yamlText);

    assert.deepEqual(result, {
      kind: 'valid',
      configuration: {
        ...defaultConfiguration,
        sources: {
          obsidian: { vault: 'notes', tag: 'tudun' },
          github: { repositories: ['owner/name'], label: 'tudun' },
        },
      },
    });
  });

  it('strips a leading hash from the tag', () => {
    const result = readConfiguration(
      lines('sources:', '  obsidian:', '    vault: notes', '    tag: "#tudun"'),
    );

    assert.deepEqual(result, {
      kind: 'valid',
      configuration: {
        ...defaultConfiguration,
        sources: { obsidian: { vault: 'notes', tag: 'tudun' } },
      },
    });
  });

  it('keeps the other standards defaults when one path is overridden', () => {
    const result = readConfiguration(lines('standards:', '  security: rules/security.md'));

    assert.deepEqual(result, {
      kind: 'valid',
      configuration: {
        ...defaultConfiguration,
        standards: { ...defaultStandardsPaths, security: 'rules/security.md' },
      },
    });
  });

  // STD-8
  it('names the key, its line and a suggestion for a misspelled key', () => {
    const problems = problemsOf(lines('plan_approval: always', 'ouput: pr'));

    assert.equal(problems.length, 1);
    assert.equal(problems.at(0)?.line, 2);
    assert.match(problems.at(0)?.message ?? '', /^Unknown key "ouput"\. Did you mean "output"\?/);
  });

  it('lists the allowed keys when an unknown key has no close match', () => {
    const problems = problemsOf(lines('sources:', '  jira: {}'));

    assert.equal(problems.at(0)?.line, 2);
    assert.match(problems.at(0)?.message ?? '', /Unknown key "jira" under "sources"\./);
    assert.match(problems.at(0)?.message ?? '', /Allowed keys here: obsidian, github/);
    assert.doesNotMatch(problems.at(0)?.message ?? '', /Did you mean/);
  });

  // STD-8
  it('reports a value of the wrong type with the key, the line and what was found', () => {
    const problems = problemsOf(lines('output: pr', 'default_repository: 42'));

    assert.deepEqual(problems, [
      {
        line: 2,
        message: '"default_repository" must be a non-empty string but found a number.',
      },
    ]);
  });

  // STD-8
  it('reports a value that is not one of the allowed choices', () => {
    const problems = problemsOf(lines('plan_approval: sometimes'));

    assert.deepEqual(problems, [
      {
        line: 1,
        message: '"plan_approval" must be one of "always", "risky", "never" but found "sometimes".',
      },
    ]);
  });

  it('reports a runner that is not known', () => {
    const problems = problemsOf(lines('roles:', '  developer: { runner: gpt }'));

    assert.equal(problems.at(0)?.line, 2);
    assert.match(problems.at(0)?.message ?? '', /"roles.developer.runner" must be one of "claude"/);
  });

  it('reports a role that names no runner', () => {
    const problems = problemsOf(lines('roles:', '  developer: { model: haiku }'));

    assert.deepEqual(problems, [
      {
        line: 2,
        message: '"roles.developer" needs a "runner" setting, one of "claude", "codex", "copilot".',
      },
    ]);
  });

  it('reports an unknown role name', () => {
    const problems = problemsOf(lines('roles:', '  devloper: { runner: claude }'));

    assert.match(
      problems.at(0)?.message ?? '',
      /^Unknown key "devloper" under "roles"\. Did you mean "developer"\?/,
    );
  });

  // STD-8
  it('reports an obsidian source that has no vault', () => {
    const problems = problemsOf(lines('sources:', '  obsidian:', '    tag: tudun'));

    assert.deepEqual(problems, [
      {
        line: 2,
        message: '"sources.obsidian" needs a "vault" setting: the path to your Obsidian vault.',
      },
    ]);
  });

  it('reports a github source that has no repositories', () => {
    const problems = problemsOf(lines('sources:', '  github:', '    label: tudun'));

    assert.equal(problems.at(0)?.line, 2);
    assert.match(problems.at(0)?.message ?? '', /"sources.github" needs a "repositories" setting/);
  });

  it('reports an empty repository list', () => {
    const problems = problemsOf(lines('sources:', '  github:', '    repositories: []'));

    assert.match(
      problems.at(0)?.message ?? '',
      /"sources.github.repositories" must name at least one/,
    );
  });

  it('reports a repository that is not written as owner/name', () => {
    const yamlText = lines(
      'sources:',
      '  github:',
      '    repositories:',
      '      - owner/name',
      '      - just-a-name',
    );

    const problems = problemsOf(yamlText);

    assert.deepEqual(problems, [
      {
        line: 5,
        message:
          '"sources.github.repositories" has "just-a-name" but each repository must be written owner/name, for example "octocat/hello-world".',
      },
    ]);
  });

  it('reports a tag that contains whitespace', () => {
    const problems = problemsOf(
      lines('sources:', '  obsidian:', '    vault: notes', '    tag: two words'),
    );

    assert.equal(problems.at(0)?.line, 4);
    assert.match(
      problems.at(0)?.message ?? '',
      /"sources.obsidian.tag" must not contain whitespace/,
    );
  });

  it('reports a standards path that is absolute', () => {
    const problems = problemsOf(lines('standards:', '  code: /etc/code.md'));

    assert.equal(problems.at(0)?.line, 2);
    assert.match(problems.at(0)?.message ?? '', /"standards.code" must be a relative path/);
  });

  // S-3
  it('reports a standards path that climbs out of the repository', () => {
    const problems = problemsOf(lines('standards:', '  code: docs/../../elsewhere.md'));

    assert.equal(problems.at(0)?.line, 2);
    assert.match(problems.at(0)?.message ?? '', /"standards.code" must stay inside the repository/);
  });

  // STD-10
  it('rejects a secret-shaped value without repeating it', () => {
    const secret = `ghp_${'x'.repeat(36)}`;

    const problems = problemsOf(lines('sources:', '  obsidian:', `    vault: ${secret}`));

    assert.equal(problems.length, 1);
    assert.equal(problems.at(0)?.line, 3);
    assert.match(problems.at(0)?.message ?? '', /"sources.obsidian.vault" looks like a secret/);
    assert.match(problems.at(0)?.message ?? '', /environment variable/);
    assert.equal(JSON.stringify(problems).includes(secret), false);
  });

  // STD-10
  it('rejects a secret-shaped value under an unknown key', () => {
    const secret = `sk-${'x'.repeat(30)}`;

    const problems = problemsOf(lines('notes:', `  api_key: ${secret}`));

    assert.equal(
      problems.some((problem) => /"notes.api_key" looks like a secret/.test(problem.message)),
      true,
    );
    assert.equal(JSON.stringify(problems).includes(secret), false);
  });

  // STD-10
  it('does not repeat a secret that was written as an unknown key', () => {
    const secret = `ghp_${'x'.repeat(36)}`;

    const problems = problemsOf(lines(`${secret}: value`));

    assert.equal(problems.length, 1);
    assert.equal(JSON.stringify(problems).includes(secret), false);
  });

  // STD-8
  it('reports every problem in one pass', () => {
    const yamlText = lines(
      'ouput: pr',
      'plan_approval: sometimes',
      'sources:',
      '  obsidian:',
      '    tag: tudun',
    );

    const problems = problemsOf(yamlText);

    assert.deepEqual(
      problems.map((problem) => problem.line),
      [1, 2, 4],
    );
  });

  it('reports a syntax error with its line instead of throwing', () => {
    const problems = problemsOf(lines('output: pr', 'sources:', '\tobsidian: x'));

    assert.equal(problems.length, 1);
    assert.equal(problems.at(0)?.line, 3);
  });

  it('reports a file whose top level is not a mapping', () => {
    const problems = problemsOf(lines('- one', '- two'));

    assert.deepEqual(problems, [
      {
        line: 1,
        message: 'The configuration file must be a mapping of settings but found a list.',
      },
    ]);
  });
});
