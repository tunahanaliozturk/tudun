import { asRecord } from '../../core/as-record.ts';
import type { GithubConfiguration } from '../../core/configuration.ts';
import type { Source, SourceReading, WorkItem } from '../../core/work-item.ts';
import type { RunCommand } from '../../edge/run-command.ts';

/**
 * The environment variable names `gh` needs to find its own configuration and
 * reach the network. tudun passes these names through to `gh` and never reads
 * their values itself (ALL-2, S-5, S-6).
 */
export const githubCommandEnvironmentNames: readonly string[] = [
  'HOME',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'XDG_CONFIG_HOME',
  'XDG_STATE_HOME',
  'XDG_DATA_HOME',
  'GH_CONFIG_DIR',
  'GH_HOST',
  'GH_TOKEN',
  'GITHUB_TOKEN',
  'HTTPS_PROXY',
  'HTTP_PROXY',
  'NO_PROXY',
  // Linux and macOS often set the proxy in lower case, and a company's own certificates here.
  'https_proxy',
  'http_proxy',
  'no_proxy',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
];

const timeoutMilliseconds = 30_000;
const timeoutSeconds = timeoutMilliseconds / 1000;

/**
 * `gh issue list --limit` is a ceiling, not a page size. A repository that
 * returns exactly this many issues cannot be told apart from one that has more,
 * so it is reported as unreachable instead of as complete (C-22).
 */
const maximumIssuesPerRepository = 200;

const maximumErrorLineLength = 200;

interface Issue {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly labelNames: readonly string[];
  readonly url?: string;
}

type RepositoryReading =
  | { readonly kind: 'read'; readonly issues: readonly Issue[] }
  | { readonly kind: 'failed'; readonly reason: string };

export function createGithubSource(
  configuration: GithubConfiguration,
  runCommand: RunCommand,
): Source {
  const name = 'github';

  const unreachable = (reason: string): SourceReading => ({
    kind: 'unreachable',
    source: name,
    reason,
  });

  async function readRepository(repository: string): Promise<RepositoryReading> {
    const result = await runCommand({
      command: 'gh',
      // Repository and label are separate elements and never reach a shell (S-2).
      arguments: [
        'issue',
        'list',
        '--repo',
        repository,
        '--label',
        configuration.label,
        '--state',
        'open',
        '--limit',
        String(maximumIssuesPerRepository),
        '--json',
        'number,title,body,labels,url',
      ],
      environmentNames: githubCommandEnvironmentNames,
      timeoutMilliseconds,
    });

    if (result.kind === 'notStarted') {
      return {
        kind: 'failed',
        reason:
          'The gh command could not be started. Install GitHub CLI, then run "gh auth login" to sign in.',
      };
    }
    if (result.kind === 'stopped') {
      return {
        kind: 'failed',
        reason: `gh was stopped while listing issues for ${repository}: ${result.reason}. Narrow the label so fewer issues carry it, then try again.`,
      };
    }
    if (result.kind === 'timedOut') {
      return {
        kind: 'failed',
        reason: `gh did not answer for ${repository} within ${String(timeoutSeconds)} seconds. Check the network and try again.`,
      };
    }
    if (result.exitCode !== 0) {
      return {
        kind: 'failed',
        reason: describeFailure(repository, result.exitCode, result.stderr),
      };
    }

    const issues = parseIssues(result.stdout);
    if (issues === undefined) {
      return {
        kind: 'failed',
        reason: `gh returned output tudun does not understand for ${repository}. Update GitHub CLI and try again.`,
      };
    }
    if (issues.length >= maximumIssuesPerRepository) {
      return {
        kind: 'failed',
        reason: `${repository} may hold more than the supported ${String(maximumIssuesPerRepository)} open issues with the label "${configuration.label}". Narrow the label so fewer issues carry it.`,
      };
    }
    return { kind: 'read', issues };
  }

  return {
    name,
    async readWorkItems() {
      const workItems: WorkItem[] = [];
      for (const repository of configuration.repositories) {
        const reading = await readRepository(repository);
        if (reading.kind === 'failed') {
          return unreachable(reading.reason);
        }
        for (const issue of reading.issues) {
          workItems.push(toWorkItem(issue, repository, configuration.label));
        }
      }
      return { kind: 'read', source: name, workItems };
    },
  };
}

function toWorkItem(issue: Issue, repository: string, markerLabel: string): WorkItem {
  const marker = markerLabel.toLowerCase();
  return {
    id: `${repository}#${String(issue.number)}`,
    source: 'github',
    title: issue.title,
    body: issue.body,
    labels: issue.labelNames.filter((label) => label.toLowerCase() !== marker),
    ...(issue.url === undefined ? {} : { url: issue.url }),
    repository,
  };
}

function describeFailure(repository: string, exitCode: number, stderr: string): string {
  const line = firstErrorLine(stderr);
  const detail =
    line === undefined ? `exit code ${String(exitCode)}` : `exit code ${String(exitCode)}: ${line}`;
  return `gh could not list issues for ${repository} (${detail}). Check the repository name and run "gh auth status".`;
}

/** The caller redacts secrets before printing (S-7); this only keeps the text short and printable. */
function firstErrorLine(stderr: string): string | undefined {
  return stderr
    .split('\n')
    .map((line) => withoutControlCharacters(line).trim())
    .find((line) => line !== '')
    ?.slice(0, maximumErrorLineLength);
}

function withoutControlCharacters(text: string): string {
  let kept = '';
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if (code === 0x09 || (code >= 0x20 && code !== 0x7f)) {
      kept += character;
    }
  }
  return kept;
}

/** Checks gh's JSON once, at the edge (C-11). Returns undefined for anything unexpected (C-23). */
function parseIssues(stdout: string): readonly Issue[] | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (!Array.isArray(parsed)) {
    return undefined;
  }

  const elements: readonly unknown[] = parsed;
  const issues: Issue[] = [];
  for (const element of elements) {
    const issue = parseIssue(element);
    if (issue === undefined) {
      return undefined;
    }
    issues.push(issue);
  }
  return issues;
}

function parseIssue(element: unknown): Issue | undefined {
  const record = asRecord(element);
  if (record === undefined) {
    return undefined;
  }
  const { number, title, body, labels, url } = record;
  if (typeof number !== 'number' || typeof title !== 'string') {
    return undefined;
  }
  return {
    number,
    title,
    body: typeof body === 'string' ? body : '',
    labelNames: parseLabelNames(labels),
    ...(typeof url === 'string' ? { url } : {}),
  };
}

function parseLabelNames(labels: unknown): readonly string[] {
  if (!Array.isArray(labels)) {
    return [];
  }
  const labelEntries: readonly unknown[] = labels;
  const names: string[] = [];
  for (const label of labelEntries) {
    const name = asRecord(label)?.name;
    if (typeof name === 'string') {
      names.push(name);
    }
  }
  return names;
}
