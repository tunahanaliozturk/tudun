// The fifth gate in docs/standards/quality.md: no call that merges a pull
// request or turns on auto-merge may exist in the source (C-27, S-9, ALL-1).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const quote = '[\'"`]';

// Each pattern is tried against a whole file, because the code builds
// commands as argument arrays, and an array can spread over several lines.
const forbidden = [
  // A command line: gh pr merge
  /\bpr\s+merge\b/gi,
  // The same as an argument array: ['pr', 'merge'], on one line or several.
  new RegExp(`${quote}pr${quote}\\s*,\\s*${quote}merge${quote}`, 'gi'),
  // The REST and GraphQL forms.
  /\bpulls\/[^\s'"`]*\/merge\b/gi,
  /\bmergePullRequest\b/gi,
  /\benablePullRequestAutoMerge\b/gi,
  /\bauto-?merge\b/gi,
  // Lets an administrator skip branch protection.
  /--admin\b/g,
];

/** Returns one `line: text` entry for each forbidden call in the text. */
export function findForbiddenCalls(text) {
  const findings = [];
  for (const pattern of forbidden) {
    for (const match of text.matchAll(pattern)) {
      const line = text.slice(0, match.index).split('\n').length;
      findings.push(`${line}: ${match[0].replace(/\s+/g, ' ')}`);
    }
  }
  return findings;
}

function checkSourceTree() {
  const sourceFiles = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts'))
    .map((name) => join('src', name));

  const findings = sourceFiles.flatMap((file) =>
    findForbiddenCalls(readFileSync(file, 'utf8')).map((finding) => `${file}:${finding}`),
  );

  if (findings.length > 0) {
    console.error('Forbidden merge call found (ADR 0003):');
    findings.forEach((finding) => console.error(`  ${finding}`));
    process.exit(1);
  }
  console.log(`No merge call in ${sourceFiles.length} source files.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  checkSourceTree();
}
