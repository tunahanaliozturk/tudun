/** The settings read from `.tudun/config.yml`, after validation and defaults (STD-8, STD-9). */
export interface Configuration {
  readonly sources: SourcesConfiguration;
  /** Used for a work item that names no target repository (SRC-8). */
  readonly defaultRepository?: string;
  readonly roles: Partial<Record<RoleName, RoleConfiguration>>;
  readonly output: OutputMode;
  readonly planApproval: PlanApproval;
  readonly standards: StandardsPaths;
}

export interface SourcesConfiguration {
  readonly obsidian?: ObsidianConfiguration;
  readonly github?: GithubConfiguration;
}

export interface ObsidianConfiguration {
  /** Path to the vault directory. A relative path is relative to the repository root. */
  readonly vault: string;
  /** The tag that marks a task for tudun, without the leading `#`. */
  readonly tag: string;
}

export interface GithubConfiguration {
  /** Repositories whose issues are read, each as `owner/name`. */
  readonly repositories: readonly string[];
  /** The label that marks an issue for tudun. */
  readonly label: string;
}

export const roleNames = ['triage', 'developer', 'reviewer'] as const;
export type RoleName = (typeof roleNames)[number];

export const runnerNames = ['claude', 'codex', 'copilot'] as const;
export type RunnerName = (typeof runnerNames)[number];

export interface RoleConfiguration {
  readonly runner: RunnerName;
  readonly model?: string;
}

export const outputModes = ['pr', 'notify'] as const;
export type OutputMode = (typeof outputModes)[number];

export const planApprovals = ['always', 'risky', 'never'] as const;
export type PlanApproval = (typeof planApprovals)[number];

/** Where the standards live in the target repository (STD-1), changeable per STD-2. */
export interface StandardsPaths {
  readonly index: string;
  readonly architecture: string;
  readonly decisions: string;
  readonly code: string;
  readonly security: string;
  readonly quality: string;
}

export const defaultMarker = 'tudun';

export const defaultStandardsPaths: StandardsPaths = {
  index: 'AGENTS.md',
  architecture: 'docs/architecture.md',
  decisions: 'docs/adr',
  code: 'docs/standards/code.md',
  security: 'docs/standards/security.md',
  quality: 'docs/standards/quality.md',
};

/**
 * What tudun uses when there is no configuration file, and the base every file
 * is laid over. The defaults are the cautious choice (STD-9): no source is read
 * until one is named, and a plan always waits for a person.
 */
export const defaultConfiguration: Configuration = {
  sources: {},
  roles: {},
  output: 'pr',
  planApproval: 'always',
  standards: defaultStandardsPaths,
};

export const configurationPath = '.tudun/config.yml';
