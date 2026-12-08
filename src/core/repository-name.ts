const repositoryNamePattern = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/**
 * True when the text has the form `owner/name` and nothing else. A target
 * repository can come from a work item, which is untrusted (S-1), and it later
 * becomes an argument to other programs, so it is checked before it is used.
 */
export function isRepositoryName(text: string): boolean {
  return repositoryNamePattern.test(text) && !text.split('/').some(isDotsOnly);
}

function isDotsOnly(part: string): boolean {
  return /^\.+$/.test(part);
}
