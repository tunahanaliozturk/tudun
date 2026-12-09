import { matchesGlob } from 'node:path/posix';

import { isMap, isNode, isScalar, isSeq, LineCounter, parseDocument } from 'yaml';

import {
  defaultConfiguration,
  defaultMarker,
  defaultRiskRules,
  defaultStandardsPaths,
  outputModes,
  planApprovals,
  roleNames,
  runnerNames,
} from './configuration.ts';
import { isRepositoryName } from './repository-name.ts';
import type {
  Configuration,
  GithubConfiguration,
  ObsidianConfiguration,
  OutputMode,
  PlanApproval,
  RoleConfiguration,
  RiskRules,
  RoleName,
  SourcesConfiguration,
  StandardsPaths,
} from './configuration.ts';
import { looksLikeSecret, redactSecrets } from './secrets.ts';

export interface ConfigurationProblem {
  /** 1-based line of the offending key or value, when it is known. */
  readonly line?: number;
  readonly message: string;
}

export type ConfigurationResult =
  | { readonly kind: 'valid'; readonly configuration: Configuration }
  | { readonly kind: 'invalid'; readonly problems: readonly ConfigurationProblem[] };

const topLevelKeys = [
  'sources',
  'default_repository',
  'roles',
  'output',
  'plan_approval',
  'standards',
  'risk',
] as const;
const riskKeys = ['high_paths', 'high_labels'] as const;
const sourceKeys = ['obsidian', 'github'] as const;
const obsidianKeys = ['vault', 'tag'] as const;
const githubKeys = ['repositories', 'label'] as const;
const roleKeys = ['runner', 'model'] as const;
const standardsNames = [
  'index',
  'architecture',
  'decisions',
  'code',
  'security',
  'quality',
] as const satisfies readonly (keyof StandardsPaths)[];

const absolutePathPattern = /^(?:[A-Za-z]:|[\\/])/;
const longestTypoDistance = 2;

interface Context {
  readonly lineCounter: LineCounter;
  readonly problems: ConfigurationProblem[];
}

/** A key with its value as the YAML parser holds them, and the dotted path used in messages. */
interface Entry {
  readonly path: string;
  readonly keyNode: unknown;
  readonly valueNode: unknown;
}

/**
 * Checks the text of `.tudun/config.yml` and lays it over the defaults (STD-8, STD-9, STD-10).
 * Reads no file and never throws for bad input: every problem comes back as a value, all
 * of them together, so one run shows the reader everything to fix.
 */
export function readConfiguration(yamlText: string): ConfigurationResult {
  const lineCounter = new LineCounter();
  // prettyErrors would quote the offending source line, which could be a secret.
  const document = parseDocument(yamlText, { lineCounter, prettyErrors: false });
  const context: Context = { lineCounter, problems: [] };

  if (document.errors.length > 0) {
    for (const error of document.errors) {
      reportAtOffset(context, error.pos[0], redactSecrets(error.message));
    }
    return invalid(context);
  }
  if (document.contents === null) {
    return { kind: 'valid', configuration: defaultConfiguration };
  }

  const configuration = readTopLevel(context, document.contents);
  findSecrets(context, document.contents, '');

  if (context.problems.length > 0 || configuration === undefined) {
    return invalid(context);
  }
  return { kind: 'valid', configuration };
}

function invalid(context: Context): ConfigurationResult {
  const problems = [...context.problems].sort(
    (first, second) => (first.line ?? Infinity) - (second.line ?? Infinity),
  );
  return { kind: 'invalid', problems };
}

function readTopLevel(context: Context, root: unknown): Configuration | undefined {
  const rootEntry: Entry = { path: '', keyNode: root, valueNode: root };
  const entries = readEntries(context, rootEntry, topLevelKeys);
  if (entries === undefined) {
    return undefined;
  }

  const defaultRepositoryEntry = entries.get('default_repository');
  const defaultRepository =
    defaultRepositoryEntry && readRepositoryName(context, defaultRepositoryEntry);

  return {
    sources: readSources(context, entries.get('sources')) ?? defaultConfiguration.sources,
    ...(defaultRepository === undefined ? {} : { defaultRepository }),
    roles: readRoles(context, entries.get('roles')) ?? defaultConfiguration.roles,
    output: readChoiceOrDefault(
      context,
      entries.get('output'),
      outputModes,
      defaultConfiguration.output,
    ),
    planApproval: readChoiceOrDefault(
      context,
      entries.get('plan_approval'),
      planApprovals,
      defaultConfiguration.planApproval,
    ),
    standards: readStandards(context, entries.get('standards')) ?? defaultStandardsPaths,
    risk: readRisk(context, entries.get('risk')) ?? defaultRiskRules,
  };
}

function readSources(context: Context, entry: Entry | undefined): SourcesConfiguration | undefined {
  if (entry === undefined) {
    return undefined;
  }
  const entries = readEntries(context, entry, sourceKeys);
  if (entries === undefined) {
    return undefined;
  }
  const obsidian = readObsidian(context, entries.get('obsidian'));
  const github = readGithub(context, entries.get('github'));
  return {
    ...(obsidian === undefined ? {} : { obsidian }),
    ...(github === undefined ? {} : { github }),
  };
}

function readObsidian(
  context: Context,
  entry: Entry | undefined,
): ObsidianConfiguration | undefined {
  if (entry === undefined) {
    return undefined;
  }
  const entries = readEntries(context, entry, obsidianKeys);
  if (entries === undefined) {
    return undefined;
  }
  const vaultEntry = entries.get('vault');
  if (vaultEntry === undefined) {
    reportKey(
      context,
      entry,
      `"${entry.path}" needs a "vault" setting: the path to your Obsidian vault.`,
    );
    return undefined;
  }
  const vault = readText(context, vaultEntry);
  const tagEntry = entries.get('tag');
  const tag = tagEntry === undefined ? defaultMarker : readTag(context, tagEntry);
  return vault === undefined || tag === undefined ? undefined : { vault, tag };
}

function readTag(context: Context, entry: Entry): string | undefined {
  const text = readText(context, entry);
  if (text === undefined) {
    return undefined;
  }
  const tag = text.replace(/^#/, '');
  if (tag === '' || /\s/.test(tag)) {
    reportValue(
      context,
      entry,
      `"${entry.path}" must not contain whitespace and must not be only "#"; write it like tudun or #tudun.`,
    );
    return undefined;
  }
  return tag;
}

function readGithub(context: Context, entry: Entry | undefined): GithubConfiguration | undefined {
  if (entry === undefined) {
    return undefined;
  }
  const entries = readEntries(context, entry, githubKeys);
  if (entries === undefined) {
    return undefined;
  }
  const repositoriesEntry = entries.get('repositories');
  if (repositoriesEntry === undefined) {
    reportKey(
      context,
      entry,
      `"${entry.path}" needs a "repositories" setting: a list of owner/name.`,
    );
    return undefined;
  }
  const repositories = readRepositories(context, repositoriesEntry);
  const labelEntry = entries.get('label');
  const label = labelEntry === undefined ? defaultMarker : readText(context, labelEntry);
  return repositories === undefined || label === undefined ? undefined : { repositories, label };
}

function readRepositories(context: Context, entry: Entry): readonly string[] | undefined {
  const node = entry.valueNode;
  if (!isSeq(node)) {
    reportValue(
      context,
      entry,
      `"${entry.path}" must be a list of owner/name repositories but found ${describe(node)}.`,
    );
    return undefined;
  }
  if (node.items.length === 0) {
    reportValue(
      context,
      entry,
      `"${entry.path}" must name at least one repository, written owner/name.`,
    );
    return undefined;
  }

  const repositories: string[] = [];
  for (const item of node.items) {
    if (isScalar(item) && typeof item.value === 'string' && isRepositoryName(item.value)) {
      repositories.push(item.value);
    } else {
      reportAtNode(
        context,
        item,
        `"${entry.path}" has ${quoteOrDescribe(item)} but each repository must be written owner/name, for example "octocat/hello-world".`,
      );
    }
  }
  return repositories.length === node.items.length ? repositories : undefined;
}

function readRoles(
  context: Context,
  entry: Entry | undefined,
): Partial<Record<RoleName, RoleConfiguration>> | undefined {
  if (entry === undefined) {
    return undefined;
  }
  const entries = readEntries(context, entry, roleNames);
  if (entries === undefined) {
    return undefined;
  }
  const roles: Partial<Record<RoleName, RoleConfiguration>> = {};
  for (const name of roleNames) {
    const roleEntry = entries.get(name);
    const role = roleEntry && readRole(context, roleEntry);
    if (role !== undefined) {
      roles[name] = role;
    }
  }
  return roles;
}

function readRole(context: Context, entry: Entry): RoleConfiguration | undefined {
  const entries = readEntries(context, entry, roleKeys);
  if (entries === undefined) {
    return undefined;
  }
  const runnerEntry = entries.get('runner');
  if (runnerEntry === undefined) {
    reportKey(
      context,
      entry,
      `"${entry.path}" needs a "runner" setting, one of ${listChoices(runnerNames)}.`,
    );
    return undefined;
  }
  const runner = readChoice(context, runnerEntry, runnerNames);
  const modelEntry = entries.get('model');
  const model = modelEntry && readText(context, modelEntry);
  if (runner === undefined) {
    return undefined;
  }
  return model === undefined ? { runner } : { runner, model };
}

function readStandards(context: Context, entry: Entry | undefined): StandardsPaths | undefined {
  if (entry === undefined) {
    return undefined;
  }
  const entries = readEntries(context, entry, standardsNames);
  if (entries === undefined) {
    return undefined;
  }
  const overrides: Partial<Record<(typeof standardsNames)[number], string>> = {};
  for (const name of standardsNames) {
    const pathEntry = entries.get(name);
    const path = pathEntry && readRelativePath(context, pathEntry);
    if (path !== undefined) {
      overrides[name] = path;
    }
  }
  return { ...defaultStandardsPaths, ...overrides };
}

function readRelativePath(context: Context, entry: Entry): string | undefined {
  const text = readText(context, entry);
  if (text === undefined) {
    return undefined;
  }
  if (absolutePathPattern.test(text)) {
    reportValue(
      context,
      entry,
      `"${entry.path}" must be a relative path inside the repository, such as docs/standards/code.md.`,
    );
    return undefined;
  }
  if (text.split(/[\\/]/).includes('..')) {
    reportValue(
      context,
      entry,
      `"${entry.path}" must stay inside the repository, so it cannot contain a ".." segment.`,
    );
    return undefined;
  }
  return text;
}

function readRisk(context: Context, entry: Entry | undefined): RiskRules | undefined {
  if (entry === undefined) {
    return undefined;
  }
  const entries = readEntries(context, entry, riskKeys);
  if (entries === undefined) {
    return undefined;
  }
  const pathsEntry = entries.get('high_paths');
  const labelsEntry = entries.get('high_labels');
  return {
    highPaths:
      pathsEntry === undefined
        ? defaultRiskRules.highPaths
        : (readList(context, pathsEntry, readPathPattern) ?? []),
    highLabels:
      labelsEntry === undefined
        ? defaultRiskRules.highLabels
        : (readList(context, labelsEntry, readText) ?? []),
  };
}

/**
 * Reads a YAML list, each item through `readItem`. An empty list is allowed. Returns
 * undefined when the value is not a list or any item has a problem (already reported).
 */
function readList(
  context: Context,
  entry: Entry,
  readItem: (context: Context, item: Entry) => string | undefined,
): readonly string[] | undefined {
  const node = entry.valueNode;
  if (!isSeq(node)) {
    reportValue(context, entry, `"${entry.path}" must be a list but found ${describe(node)}.`);
    return undefined;
  }
  const values: string[] = [];
  node.items.forEach((item, index) => {
    const path = `${entry.path}[${String(index)}]`;
    const value = readItem(context, { path, keyNode: item, valueNode: item });
    if (value !== undefined) {
      values.push(value);
    }
  });
  return values.length === node.items.length ? values : undefined;
}

/** A relative path glob that `matchesGlob` accepts. Only the pattern is checked, never a file. */
function readPathPattern(context: Context, entry: Entry): string | undefined {
  const pattern = readRelativePath(context, entry);
  if (pattern === undefined) {
    return undefined;
  }
  try {
    matchesGlob('a/b', pattern);
  } catch {
    // Reported against the list, not the item: the pattern may be too long to quote.
    reportValue(
      context,
      entry,
      `"${entry.path.replace(/\[\d+\]$/, '')}" has a pattern tudun cannot read. Write it as a glob such as src/auth/** or **/migrations/**.`,
    );
    return undefined;
  }
  return pattern;
}

/**
 * Reads the keys of a mapping, reporting any that are not in `allowedKeys`.
 * Returns undefined when the value is not a mapping at all.
 */
function readEntries(
  context: Context,
  entry: Entry,
  allowedKeys: readonly string[],
): Map<string, Entry> | undefined {
  const node = entry.valueNode;
  if (!isMap(node)) {
    const subject = entry.path === '' ? 'The configuration file' : `"${entry.path}"`;
    reportValue(
      context,
      entry,
      `${subject} must be a mapping of settings but found ${describe(node)}.`,
    );
    return undefined;
  }

  const entries = new Map<string, Entry>();
  for (const pair of node.items) {
    const key = isScalar(pair.key) ? String(pair.key.value) : describe(pair.key);
    if (!allowedKeys.includes(key)) {
      reportUnknownKey(context, { key, keyNode: pair.key, parentPath: entry.path, allowedKeys });
      continue;
    }
    const path = entry.path === '' ? key : `${entry.path}.${key}`;
    entries.set(key, { path, keyNode: pair.key, valueNode: pair.value });
  }
  return entries;
}

interface UnknownKey {
  readonly key: string;
  readonly keyNode: unknown;
  readonly parentPath: string;
  readonly allowedKeys: readonly string[];
}

function reportUnknownKey(context: Context, unknownKey: UnknownKey): void {
  // The name is echoed, so it goes through redaction in case someone pasted a secret as a key.
  const name = redactSecrets(unknownKey.key);
  const location = unknownKey.parentPath === '' ? '' : ` under "${unknownKey.parentPath}"`;
  const suggestion = closestKey(unknownKey.key, unknownKey.allowedKeys);
  const hint = suggestion === undefined ? '' : ` Did you mean "${suggestion}"?`;
  const allowed = unknownKey.allowedKeys.join(', ');
  reportAtNode(
    context,
    unknownKey.keyNode,
    `Unknown key "${name}"${location}.${hint} Allowed keys here: ${allowed}.`,
  );
}

function closestKey(key: string, allowedKeys: readonly string[]): string | undefined {
  let closest: string | undefined;
  let closestDistance = longestTypoDistance + 1;
  for (const allowedKey of allowedKeys) {
    const distance = editDistance(key, allowedKey);
    if (distance < closestDistance && distance < key.length) {
      closest = allowedKey;
      closestDistance = distance;
    }
  }
  return closest;
}

/** Levenshtein distance: the fewest single-character edits that turn one text into the other. */
function editDistance(first: string, second: string): number {
  let previousRow = Array.from({ length: second.length + 1 }, (_, index) => index);
  for (let row = 1; row <= first.length; row += 1) {
    const currentRow = [row];
    for (let column = 1; column <= second.length; column += 1) {
      const substitutionCost = first[row - 1] === second[column - 1] ? 0 : 1;
      currentRow.push(
        Math.min(
          (previousRow[column] ?? 0) + 1,
          (currentRow[column - 1] ?? 0) + 1,
          (previousRow[column - 1] ?? 0) + substitutionCost,
        ),
      );
    }
    previousRow = currentRow;
  }
  return previousRow[second.length] ?? 0;
}

function readRepositoryName(context: Context, entry: Entry): string | undefined {
  const text = readText(context, entry);
  if (text === undefined || isRepositoryName(text)) {
    return text;
  }
  reportValue(
    context,
    entry,
    `"${entry.path}" must be written owner/name, for example "octocat/hello-world".`,
  );
  return undefined;
}

function readText(context: Context, entry: Entry): string | undefined {
  const node = entry.valueNode;
  if (isScalar(node) && typeof node.value === 'string' && node.value.trim() !== '') {
    return node.value;
  }
  reportValue(
    context,
    entry,
    `"${entry.path}" must be a non-empty string but found ${describe(node)}.`,
  );
  return undefined;
}

function readChoice<Choice extends string>(
  context: Context,
  entry: Entry,
  choices: readonly Choice[],
): Choice | undefined {
  const node = entry.valueNode;
  const choice = isScalar(node) ? choices.find((candidate) => candidate === node.value) : undefined;
  if (choice === undefined) {
    reportValue(
      context,
      entry,
      `"${entry.path}" must be one of ${listChoices(choices)} but found ${quoteOrDescribe(node)}.`,
    );
  }
  return choice;
}

function readChoiceOrDefault<Choice extends OutputMode | PlanApproval>(
  context: Context,
  entry: Entry | undefined,
  choices: readonly Choice[],
  fallback: Choice,
): Choice {
  return (entry && readChoice(context, entry, choices)) ?? fallback;
}

function listChoices(choices: readonly string[]): string {
  return choices.map((choice) => `"${choice}"`).join(', ');
}

/** What a node is, for a message. A string is shown (redacted); anything else is only named. */
function quoteOrDescribe(node: unknown): string {
  if (isScalar(node) && typeof node.value === 'string') {
    return `"${redactSecrets(node.value)}"`;
  }
  return describe(node);
}

function describe(node: unknown): string {
  if (isMap(node)) {
    return 'a mapping';
  }
  if (isSeq(node)) {
    return 'a list';
  }
  if (!isScalar(node)) {
    return 'something that is not a plain value';
  }
  if (node.value === null) {
    return 'nothing';
  }
  if (typeof node.value === 'string') {
    return node.value.trim() === '' ? 'an empty string' : 'a string';
  }
  return `a ${typeof node.value}`;
}

/** STD-10: no string anywhere in the file, under any key, may be shaped like a secret. */
function findSecrets(context: Context, node: unknown, path: string): void {
  if (isMap(node)) {
    for (const pair of node.items) {
      const key = isScalar(pair.key) ? String(pair.key.value) : '(complex key)';
      findSecrets(context, pair.value, path === '' ? key : `${path}.${key}`);
    }
  } else if (isSeq(node)) {
    node.items.forEach((item, index) => {
      findSecrets(context, item, `${path}[${String(index)}]`);
    });
  } else if (isScalar(node) && typeof node.value === 'string' && looksLikeSecret(node.value)) {
    reportAtNode(
      context,
      node,
      `"${path}" looks like a secret. Do not keep secrets in this file: put it in an environment variable and let the tool that needs it read it from there.`,
    );
  }
}

function reportKey(context: Context, entry: Entry, message: string): void {
  reportAtNode(context, entry.keyNode, message);
}

function reportValue(context: Context, entry: Entry, message: string): void {
  const node = lineOf(context, entry.valueNode) === undefined ? entry.keyNode : entry.valueNode;
  reportAtNode(context, node, message);
}

function reportAtNode(context: Context, node: unknown, message: string): void {
  const offset = isNode(node) ? node.range?.[0] : undefined;
  if (offset === undefined) {
    context.problems.push({ message });
  } else {
    reportAtOffset(context, offset, message);
  }
}

function reportAtOffset(context: Context, offset: number, message: string): void {
  context.problems.push({ line: context.lineCounter.linePos(offset).line, message });
}

function lineOf(context: Context, node: unknown): number | undefined {
  const offset = isNode(node) ? node.range?.[0] : undefined;
  return offset === undefined ? undefined : context.lineCounter.linePos(offset).line;
}
