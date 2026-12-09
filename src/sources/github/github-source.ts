import { asRecord } from '../../core/as-record.ts';
import type { GithubConfiguration } from '../../core/configuration.ts';
import { redactSecrets } from '../../core/secrets.ts';
import type {
  ItemState,
  ItemUpdate,
  Source,
  SourceReading,
  WorkItem,
} from '../../core/work-item.ts';
import type { CommandResult, RunCommand } from '../../edge/run-command.ts';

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

/** Ends every comment tudun writes, so a later read can tell it from a person's comment (TRI-7). */
const tudunCommentMarker = '<!-- tudun -->';

/** Every label tudun sets starts with this, so a read can leave them all out (TRI-7). */
const tudunLabelPrefix = 'tudun:';

const stateLabels: Readonly<Record<ItemState, string>> = {
  needsInformation: 'tudun: needs information',
  ready: 'tudun: ready',
  outOfScope: 'tudun: out of scope',
};

const stateLabelDescription = 'Set by tudun';

/** `owner/name#number`, with digits only after the `#`. Each part is bounded by `#`, so the match is linear. */
const issueIdPattern = /^([^#]+)#([0-9]+)$/;

interface Issue {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly labelNames: readonly string[];
  readonly url?: string;
  readonly commentBodies: readonly string[];
}

interface IssueLocation {
  readonly repository: string;
  readonly number: string;
}

interface UpdateStep {
  /** Finishes "gh could not ...", for the failure message. */
  readonly doing: string;
  readonly arguments: readonly string[];
  /** A failure whose error output holds this text means the step's work was already done. */
  readonly fineWhenItSays?: string;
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
        'number,title,body,labels,url,comments',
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

    async postUpdate(workItem, update) {
      const location = locateIssue(workItem, configuration.repositories);
      if (typeof location === 'string') {
        return { kind: 'failed', reason: location };
      }
      for (const step of updateSteps(location, update)) {
        const result = await runCommand({
          command: 'gh',
          arguments: step.arguments,
          environmentNames: githubCommandEnvironmentNames,
          timeoutMilliseconds,
        });
        if (alreadyDone(result, step)) {
          continue;
        }
        const problem = describeStepProblem(result, step, workItem.id);
        if (problem !== undefined) {
          return { kind: 'failed', reason: problem };
        }
      }
      return { kind: 'written' };
    },
  };
}

/**
 * tudun writes only where the item came from (S-10). Returns the place to
 * write, or the reason there is none.
 */
function alreadyDone(result: CommandResult, step: UpdateStep): boolean {
  return (
    step.fineWhenItSays !== undefined &&
    result.kind === 'finished' &&
    result.exitCode !== 0 &&
    result.stderr.includes(step.fineWhenItSays)
  );
}

function locateIssue(workItem: WorkItem, repositories: readonly string[]): IssueLocation | string {
  if (workItem.source !== 'github') {
    return `The item ${workItem.id} came from "${workItem.source}", not from github, so the github source will not write to it.`;
  }
  const match = issueIdPattern.exec(workItem.id);
  const repository = match?.[1];
  const number = match?.[2];
  if (repository === undefined || number === undefined) {
    return `The item id "${workItem.id}" is not written owner/name#number, so tudun cannot tell which issue to update.`;
  }
  if (!repositories.includes(repository)) {
    return `The item ${workItem.id} belongs to ${repository}, which is not in "repositories" in the configuration. tudun writes only to the repositories it reads from.`;
  }
  return { repository, number };
}

/**
 * The labels come before the comment on purpose. When a later step fails, the
 * next run repeats the whole update: repeating a label is harmless, while a
 * repeated comment is a second copy of the question.
 */
function updateSteps(location: IssueLocation, update: ItemUpdate): readonly UpdateStep[] {
  const { repository, number } = location;
  const createLabels = Object.values(stateLabels).map((label): UpdateStep => ({
    doing: `create the label "${label}"`,
    arguments: [
      'label',
      'create',
      label,
      '--repo',
      repository,
      '--description',
      stateLabelDescription,
    ],
    // Without --force gh refuses to touch a label that exists, so a colour the team chose stays.
    fineWhenItSays: 'already exists',
  }));
  const otherLabels = Object.entries(stateLabels)
    .filter(([state]) => state !== update.state)
    .map(([, label]) => label);
  // SRC-13: the issue text is never edited, so there is no --body on this call.
  const editLabels: UpdateStep = {
    doing: 'change the labels',
    arguments: [
      'issue',
      'edit',
      number,
      '--repo',
      repository,
      '--add-label',
      stateLabels[update.state],
      '--remove-label',
      otherLabels.join(','),
    ],
  };
  if (update.text === undefined) {
    return [...createLabels, editLabels];
  }
  const addComment: UpdateStep = {
    doing: 'add the comment',
    arguments: [
      'issue',
      'comment',
      number,
      '--repo',
      repository,
      '--body',
      `${redactSecrets(update.text)}\n\n${tudunCommentMarker}`,
    ],
  };
  return [...createLabels, editLabels, addComment];
}

/** Returns what went wrong with a finished step, or undefined when it worked (C-22). */
function describeStepProblem(
  result: CommandResult,
  step: UpdateStep,
  issueId: string,
): string | undefined {
  if (result.kind === 'finished' && result.exitCode === 0) {
    return undefined;
  }
  const subject = `gh could not ${step.doing} for ${issueId}`;
  if (result.kind === 'notStarted') {
    return `${subject}: it could not be started. Install GitHub CLI, then run "gh auth login" to sign in.`;
  }
  if (result.kind === 'stopped') {
    return `${subject}: it was stopped, because ${result.reason}. Try again.`;
  }
  if (result.kind === 'timedOut') {
    return `${subject}: it did not answer within ${String(timeoutSeconds)} seconds. Check the network and try again.`;
  }
  const line = firstErrorLine(result.stderr);
  const detail =
    line === undefined
      ? `exit code ${String(result.exitCode)}`
      : `exit code ${String(result.exitCode)}: ${line}`;
  return `${subject} (${detail}). Check that you may write to the repository and run "gh auth status". tudun repeats the update on its next run.`;
}

function toWorkItem(issue: Issue, repository: string, markerLabel: string): WorkItem {
  const marker = markerLabel.toLowerCase();
  return {
    id: `${repository}#${String(issue.number)}`,
    source: 'github',
    title: issue.title,
    body: issue.body,
    // The item's revision (TRI-7) is computed from labels and comments, so what
    // tudun set itself must not look like a change made by a person.
    labels: issue.labelNames.filter((label) => {
      const lower = label.toLowerCase();
      return lower !== marker && !lower.startsWith(tudunLabelPrefix);
    }),
    comments: issue.commentBodies.filter((body) => !body.includes(tudunCommentMarker)),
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
  const { number, title, body, labels, url, comments } = record;
  if (typeof number !== 'number' || typeof title !== 'string') {
    return undefined;
  }
  return {
    number,
    title,
    body: typeof body === 'string' ? body : '',
    labelNames: parseLabelNames(labels),
    commentBodies: parseCommentBodies(comments),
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

function parseCommentBodies(comments: unknown): readonly string[] {
  if (!Array.isArray(comments)) {
    return [];
  }
  const commentEntries: readonly unknown[] = comments;
  const bodies: string[] = [];
  for (const comment of commentEntries) {
    const body = asRecord(comment)?.body;
    if (typeof body === 'string') {
      bodies.push(body);
    }
  }
  return bodies;
}
