import { matchesGlob } from 'node:path/posix';

import type { RiskRules } from './configuration.ts';
import type { RiskAssessment } from './triage-verdict.ts';
import type { WorkItem } from './work-item.ts';

const maximumPathLength = 300;
const trailingPunctuation = '.:!?';
// Added to a token so that a folder named without a trailing slash (`src/auth`) matches a pattern for what is inside it.
const folderEntrySuffix = '/_';
const linkSeparator = '://';
// In a GitHub link `/<owner>/<repo>/<kind>/<ref>/<path>`, only the path is a file in the repository.
const repositoryFileKinds = new Set(['blob', 'tree', 'raw', 'blame', 'edit']);
const segmentsBeforeRepositoryPath = 4;

/**
 * Decides whether a work item is high risk (PLN-8) and says why (PLN-9). It is
 * high exactly when a label or a path named in the text matches a rule. The
 * reasons list labels first, in item order, then paths in the order the text
 * names them.
 */
export function assessRisk(workItem: WorkItem, rules: RiskRules): RiskAssessment {
  const reasons = [
    ...labelReasons(workItem.labels, rules.highLabels),
    ...pathReasons(`${workItem.title}\n${workItem.body}`, rules.highPaths),
  ];
  return { riskClass: reasons.length > 0 ? 'high' : 'normal', reasons };
}

function labelReasons(labels: readonly string[], highLabels: readonly string[]): string[] {
  const highNames = new Set(highLabels.map((label) => label.toLowerCase()));
  const reported = new Set<string>();
  const reasons: string[] = [];

  for (const label of labels) {
    const name = label.toLowerCase();
    if (highNames.has(name) && !reported.has(name)) {
      reported.add(name);
      reasons.push(`It carries the label "${label}".`);
    }
  }
  return reasons;
}

function pathReasons(text: string, highPaths: readonly string[]): string[] {
  const reasons: string[] = [];

  for (const path of findPaths(text)) {
    for (const pattern of highPaths) {
      if (matchesPattern(path, pattern)) {
        reasons.push(`It names the path ${path}, which matches ${pattern}.`);
      }
    }
  }
  return reasons;
}

/**
 * The distinct paths named in a text, in order of first appearance. The text
 * is written by a stranger: a token is only ever compared with a pattern, and
 * the split is a single character class, so a long text costs one pass.
 */
function findPaths(text: string): string[] {
  const paths = new Set<string>();

  for (const token of text.split(/[\s`"'()[\]<>,;]+/)) {
    if (!looksLikePath(token)) {
      continue;
    }
    const path = cleanPath(token);
    if (path !== '' && path.length <= maximumPathLength) {
      paths.add(path);
    }
  }
  return [...paths];
}

function looksLikePath(token: string): boolean {
  return token.includes('/') || token.includes('\\') || endsInFileExtension(token);
}

/** A dot followed by one to five letters or digits at the very end. */
function endsInFileExtension(token: string): boolean {
  const dot = token.lastIndexOf('.');
  const extension = token.slice(dot + 1);
  return (
    dot >= 0 && extension.length >= 1 && extension.length <= 5 && /^[A-Za-z0-9]+$/.test(extension)
  );
}

/**
 * A link is read as its path: no scheme, host, query or fragment, and for a
 * GitHub file link no owner, repository or branch either, so a link to
 * `.../blob/main/src/auth/login.ts` is judged as `src/auth/login.ts`.
 */
function pathOfLink(link: string): string {
  const afterScheme = link.slice(link.indexOf(linkSeparator) + linkSeparator.length);
  const firstSlash = afterScheme.indexOf('/');
  if (firstSlash < 0) {
    return '';
  }
  const withoutHost = afterScheme.slice(firstSlash + 1);
  const end = [withoutHost.indexOf('?'), withoutHost.indexOf('#')]
    .filter((position) => position >= 0)
    .reduce((first, position) => Math.min(first, position), withoutHost.length);
  const path = withoutHost.slice(0, end);

  const segments = path.split('/');
  const isRepositoryFile =
    segments.length > segmentsBeforeRepositoryPath && repositoryFileKinds.has(segments[2] ?? '');
  return isRepositoryFile ? segments.slice(segmentsBeforeRepositoryPath).join('/') : path;
}

function cleanPath(token: string): string {
  let path = (token.includes(linkSeparator) ? pathOfLink(token) : token).replaceAll('\\', '/');
  if (path.startsWith('./')) {
    path = path.slice(2);
  }
  let end = path.length;
  while (end > 0 && trailingPunctuation.includes(path.charAt(end - 1))) {
    end -= 1;
  }
  return path.slice(0, end);
}

/**
 * Compares without regard to case and without a leading slash, so
 * `/.github/ci.yml` matches `.github/**`. The reason still shows the path and
 * the pattern as written.
 */
function matchesPattern(path: string, pattern: string): boolean {
  const comparable = withoutLeadingSlashes(path).toLowerCase();
  const comparablePattern = pattern.toLowerCase();
  try {
    return (
      matchesGlob(comparable, comparablePattern) ||
      matchesGlob(`${comparable}${folderEntrySuffix}`, comparablePattern)
    );
  } catch {
    // The configuration reader rejects a pattern matchesGlob cannot read. This
    // only guards the rule from a configuration built by hand: skip the pattern.
    return false;
  }
}

function withoutLeadingSlashes(path: string): string {
  let start = 0;
  while (path.charAt(start) === '/') {
    start += 1;
  }
  return path.slice(start);
}
