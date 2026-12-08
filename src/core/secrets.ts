const redactedMarker = '[redacted]';

// Each prefix must not sit inside a longer word, so "task-force-..." is not an "sk-" key.
const notAfterWordCharacter = '(?<![A-Za-z0-9])';

/** Credentials that are recognisable by how they start. One list serves both checks below. */
const knownKeyPatterns: readonly RegExp[] = [
  new RegExp(`${notAfterWordCharacter}sk-[A-Za-z0-9_-]{20,}`, 'g'),
  new RegExp(`${notAfterWordCharacter}gh[pos]_[A-Za-z0-9]{20,}`, 'g'),
  new RegExp(`${notAfterWordCharacter}github_pat_[A-Za-z0-9_]{20,}`, 'g'),
  new RegExp(`${notAfterWordCharacter}xox[bpa]-[A-Za-z0-9-]{10,}`, 'g'),
  new RegExp(`${notAfterWordCharacter}AKIA[A-Z0-9]{16}`, 'g'),
  // A whole key block when it is there, otherwise just the header line.
  /-----BEGIN [A-Z ]*PRIVATE KEY-----(?:[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----)?/g,
];

/** Any unbroken run this long that has letters and digits is treated as a key nobody can recognise. */
const longTokenPattern = /[A-Za-z0-9+/_=-]{40,}/g;

/**
 * A long token with more than two slashes is a path (`/home/me/some-long-directory-2026/notes`),
 * not a key: base64 rarely has that many. This keeps long vault paths from being rejected.
 */
const mostSlashesInAToken = 2;

function isLongTokenSecret(token: string): boolean {
  const slashCount = token.split('/').length - 1;
  return /[A-Za-z]/.test(token) && /[0-9]/.test(token) && slashCount <= mostSlashesInAToken;
}

/** True when the text, or something inside it, is shaped like a credential (S-7, STD-10). */
export function looksLikeSecret(text: string): boolean {
  // `search` ignores the `g` flag and `lastIndex`, so the shared patterns hold no state.
  if (knownKeyPatterns.some((pattern) => text.search(pattern) !== -1)) {
    return true;
  }
  return (text.match(longTokenPattern) ?? []).some(isLongTokenSecret);
}

/** The single redaction function (S-7): every secret-shaped part becomes `[redacted]`. */
export function redactSecrets(text: string): string {
  const withoutKnownKeys = knownKeyPatterns.reduce(
    (current, pattern) => current.replaceAll(pattern, redactedMarker),
    text,
  );
  return withoutKnownKeys.replaceAll(longTokenPattern, (token) =>
    isLongTokenSecret(token) ? redactedMarker : token,
  );
}
