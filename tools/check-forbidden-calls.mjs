// The fifth gate in docs/standards/quality.md: no call that merges a pull
// request or turns on auto-merge may exist in the source (C-27, S-9, ALL-1).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const forbidden = [
  /\bpr\s+merge\b/i,
  /\bpulls\/[^\s'"`]*\/merge\b/i,
  /\bmergePullRequest\b/i,
  /\benablePullRequestAutoMerge\b/i,
  /\bauto-?merge\b/i,
  /--admin\b/,
];

const sourceFiles = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.ts'))
  .map((name) => join('src', name));

const findings = [];
for (const file of sourceFiles) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    if (forbidden.some((pattern) => pattern.test(line))) {
      findings.push(`${file}:${index + 1}: ${line.trim()}`);
    }
  });
}

if (findings.length > 0) {
  console.error('Forbidden merge call found (ADR 0003):');
  findings.forEach((finding) => console.error(`  ${finding}`));
  process.exit(1);
}
console.log(`No merge call in ${sourceFiles.length} source files.`);
