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
 * A part of a token that reads as a word or a number: letters, or digits, or
 * letters followed by a short number (`v2`, `q3`, `projects2026`).
 */
const plainPartPattern = /^(?:[A-Za-z]+[0-9]{0,4}|[0-9]+)$/;

/**
 * A long token made only of plain parts is a name or a path, such as
 * `handle-payment-retry-for-2026-q3-billing-cycle` or a long vault path, and
 * not a key. A key has at least one part where letters and digits are mixed.
 * A key that happens to split into plain parts only would be missed; the
 * known prefixes above are the stronger check.
 */
function isLongTokenSecret(token: string): boolean {
  const parts = token.split(/[-_/+=]+/).filter((part) => part !== '');
  return /[A-Za-z]/.test(token) && /[0-9]/.test(token) && !parts.every(isPlainPart);
}

function isPlainPart(part: string): boolean {
  return plainPartPattern.test(part);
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
