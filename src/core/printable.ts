import { redactSecrets } from './secrets.ts';

const maximumLineLength = 200;

/**
 * Makes text from outside safe to print on one terminal line (S-1, S-7).
 * Secrets are redacted, and control characters are replaced so that a work
 * item title cannot move the cursor, change colours or fake a line of output.
 */
export function toPrintableLine(untrustedText: string): string {
  const withoutControlCharacters = redactSecrets(untrustedText)
    // Cc: control characters. Cf: invisible format characters, which include the ones that reverse text direction.
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ')
    .trim();
  if (withoutControlCharacters.length <= maximumLineLength) {
    return withoutControlCharacters;
  }
  return `${withoutControlCharacters.slice(0, maximumLineLength - 1)}…`;
}
