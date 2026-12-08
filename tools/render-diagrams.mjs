// Renders the README diagrams, the logo and the social card to PNG with headless Chrome.
//
//   node tools/render-diagrams.mjs
//
// Set CHROME to the browser binary if it is not in a usual place. Each diagram is drawn at
// 880 CSS pixels wide (the width of a README column on GitHub) and captured at 2x, so text
// stays sharp and is never scaled down below its drawn size.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const themes = {
  light: {
    ink: '#14181F',
    muted: '#5B6573',
    line: '#8A94A3',
    boxFill: '#FFFFFF',
    boxStroke: '#CFD5DD',
    softFill: '#F4F6F8',
    softStroke: '#E1E5EA',
    accent: '#0E8F94',
    accentFill: '#E3F5F5',
    accentStroke: '#14A3A8',
  },
  dark: {
    ink: '#F2F4F5',
    muted: '#A3ADBA',
    line: '#7C8695',
    boxFill: '#1A1F27',
    boxStroke: '#3A4350',
    softFill: '#13171D',
    softStroke: '#2A313B',
    accent: '#3CCBD0',
    accentFill: '#0F3436',
    accentStroke: '#14A3A8',
  },
};

const font = `'Segoe UI', 'Inter', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif`;

const escapeText = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function text(
  theme,
  x,
  y,
  content,
  { size = 15, weight = 600, fill = theme.ink, anchor = 'middle' } = {},
) {
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${escapeText(content)}</text>`;
}

function panel(theme, x, y, width, height, kind = 'plain') {
  const colours = {
    plain: [theme.boxFill, theme.boxStroke],
    soft: [theme.softFill, theme.softStroke],
    accent: [theme.accentFill, theme.accentStroke],
  }[kind];
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="10" fill="${colours[0]}" stroke="${colours[1]}" stroke-width="1.5"/>`;
}

// A box with a title and one line beneath it, both centred.
function step(theme, x, y, width, height, title, subtitle, kind = 'plain') {
  const centre = x + width / 2;
  const middle = y + height / 2;
  const titleFill = kind === 'accent' ? theme.accent : theme.ink;
  return [
    panel(theme, x, y, width, height, kind),
    text(theme, centre, subtitle ? middle - 3 : middle + 5, title, { fill: titleFill }),
    subtitle
      ? text(theme, centre, middle + 16, subtitle, { size: 12.5, weight: 400, fill: theme.muted })
      : '',
  ].join('');
}

// A line through the given points, ending in an arrowhead.
function arrow(theme, points, { dashed = false, colour = theme.line, width = 1.6 } = {}) {
  const [fromX, fromY] = points[points.length - 2];
  const [toX, toY] = points[points.length - 1];
  const angle = Math.atan2(toY - fromY, toX - fromX);
  const head = 8;
  const spread = 0.42;
  const left = [toX - head * Math.cos(angle - spread), toY - head * Math.sin(angle - spread)];
  const right = [toX - head * Math.cos(angle + spread), toY - head * Math.sin(angle + spread)];
  const path = points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x} ${y}`).join(' ');
  const dash = dashed ? ' stroke-dasharray="5 5"' : '';
  return [
    `<path d="${path}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="round"${dash}/>`,
    `<path d="M${left[0]} ${left[1]} L${toX} ${toY} L${right[0]} ${right[1]}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`,
  ].join('');
}

function tick(theme, x, y) {
  return `<path d="M${x - 6} ${y} l4 4 l8 -9" fill="none" stroke="${theme.muted}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function cross(theme, x, y) {
  return `<path d="M${x - 5} ${y - 5} l10 10 M${x + 5} ${y - 5} l-10 10" fill="none" stroke="${theme.accent}" stroke-width="2" stroke-linecap="round"/>`;
}

function logoMark(theme, x, y, size) {
  const scale = size / 120;
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <path d="M83.67 43.67 60 20 20 60l40 40 23.67-23.67" fill="none" stroke="${theme.ink}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="97" cy="60" r="8" fill="#14A3A8"/></g>`;
}

// ---------------------------------------------------------------------------------------------

function flow(theme) {
  const names = [
    ['Read', 'your tickets'],
    ['Triage', 'clear enough?'],
    ['Plan', 'before code'],
    ['Build', 'own worktree'],
    ['Gates', 'your commands'],
    ['Review', 'second model'],
    ['Pull request', 'with evidence'],
  ];
  const left = (index) => 16 + index * 124;
  const centre = (index) => left(index) + 52;
  const parts = [];

  names.forEach(([title, subtitle], index) => {
    parts.push(step(theme, left(index), 28, 104, 64, title, subtitle));
    if (index > 0)
      parts.push(
        arrow(theme, [
          [left(index) - 20, 60],
          [left(index) - 2, 60],
        ]),
      );
  });

  parts.push(
    arrow(
      theme,
      [
        [centre(1), 92],
        [centre(1), 148],
      ],
      { dashed: true },
    ),
  );
  parts.push(
    step(theme, 82, 150, 220, 56, 'Not clear enough?', 'Asks on the ticket, then stops', 'soft'),
  );

  parts.push(
    arrow(
      theme,
      [
        [centre(4), 92],
        [centre(4), 148],
      ],
      { dashed: true },
    ),
  );
  parts.push(
    arrow(
      theme,
      [
        [centre(5), 92],
        [centre(5), 148],
      ],
      { dashed: true },
    ),
  );
  parts.push(
    arrow(
      theme,
      [
        [centre(3), 150],
        [centre(3), 94],
      ],
      { dashed: true },
    ),
  );
  parts.push(
    step(
      theme,
      364,
      150,
      340,
      56,
      'A gate fails or the reviewer objects',
      'Back to Build, within the budget',
      'soft',
    ),
  );

  parts.push(
    arrow(
      theme,
      [
        [centre(6), 92],
        [centre(6), 148],
      ],
      { colour: theme.accentStroke },
    ),
  );
  parts.push(step(theme, 716, 150, 148, 56, 'A person decides', 'approve or refuse', 'accent'));

  parts.push(
    arrow(theme, [
      [790, 206],
      [790, 258],
    ]),
  );
  parts.push(panel(theme, 16, 260, 848, 52, 'plain'));
  parts.push(text(theme, 40, 291, 'Ledger', { anchor: 'start' }));
  parts.push(
    text(
      theme,
      108,
      291,
      'One record per work item: what ran, who approved, who refused, and why.',
      { size: 13.5, weight: 400, fill: theme.muted, anchor: 'start' },
    ),
  );

  parts.push(
    text(
      theme,
      440,
      348,
      'tudun stops at the pull request. Merging is always a person\u2019s decision.',
      { size: 14.5, fill: theme.accent },
    ),
  );
  return { width: 880, height: 372, body: parts.join('') };
}

function triage(theme) {
  const parts = [];

  parts.push(panel(theme, 24, 40, 230, 200));
  parts.push(
    text(theme, 44, 68, 'Work item', {
      size: 12.5,
      weight: 400,
      fill: theme.muted,
      anchor: 'start',
    }),
  );
  parts.push(text(theme, 44, 98, 'Login is slow', { anchor: 'start' }));
  parts.push(
    text(theme, 44, 126, 'It takes too long to sign in.', {
      size: 13,
      weight: 400,
      fill: theme.muted,
      anchor: 'start',
    }),
  );
  parts.push(
    text(theme, 44, 146, 'Please fix it.', {
      size: 13,
      weight: 400,
      fill: theme.muted,
      anchor: 'start',
    }),
  );
  parts.push(
    `<rect x="44" y="188" width="96" height="26" rx="13" fill="${theme.softFill}" stroke="${theme.softStroke}" stroke-width="1.5"/>`,
  );
  parts.push(text(theme, 92, 206, 'label: tudun', { size: 12.5, weight: 400, fill: theme.muted }));

  parts.push(
    arrow(theme, [
      [254, 140],
      [298, 140],
    ]),
  );

  parts.push(panel(theme, 300, 40, 258, 200));
  parts.push(text(theme, 322, 72, 'Triage checks four things', { anchor: 'start' }));
  const checks = [
    ['Goal', true],
    ['Acceptance criterion', false],
    ['Scope', true],
    ['Affected area', false],
  ];
  checks.forEach(([name, present], index) => {
    const y = 108 + index * 34;
    parts.push(present ? tick(theme, 332, y) : cross(theme, 332, y));
    parts.push(
      text(theme, 354, y + 5, name, {
        size: 14,
        weight: present ? 400 : 600,
        fill: present ? theme.muted : theme.ink,
        anchor: 'start',
      }),
    );
    if (!present)
      parts.push(
        text(theme, 540, y + 5, 'missing', {
          size: 12.5,
          weight: 400,
          fill: theme.accent,
          anchor: 'end',
        }),
      );
  });

  parts.push(
    arrow(
      theme,
      [
        [558, 140],
        [584, 140],
        [584, 68],
        [608, 68],
      ],
      { dashed: true },
    ),
  );
  parts.push(
    arrow(
      theme,
      [
        [584, 140],
        [584, 212],
        [608, 212],
      ],
      { dashed: true },
    ),
  );
  parts.push(
    arrow(
      theme,
      [
        [558, 140],
        [608, 140],
      ],
      { colour: theme.accentStroke, width: 2 },
    ),
  );
  parts.push(step(theme, 610, 40, 246, 56, 'Ready', 'Goes on to planning'));
  parts.push(
    step(
      theme,
      610,
      112,
      246,
      56,
      'Needs information',
      'Questions written on the ticket',
      'accent',
    ),
  );
  parts.push(step(theme, 610, 184, 246, 56, 'Out of scope', 'Reported, nothing is built'));

  parts.push(panel(theme, 24, 262, 832, 48, 'soft'));
  parts.push(text(theme, 44, 291, 'tudun asks:', { size: 13.5, anchor: 'start' }));
  parts.push(
    text(
      theme,
      128,
      291,
      '\u201CHow will we know it is fixed? Where is it slow: the page, the API or the query?\u201D',
      { size: 13.5, weight: 400, fill: theme.muted, anchor: 'start' },
    ),
  );
  return { width: 880, height: 334, body: parts.join('') };
}

function roles(theme) {
  const parts = [];
  const columns = [
    { x: 40, title: 'Triage', subtitle: 'Is the ticket clear?', setting: 'claude \u00B7 haiku' },
    { x: 330, title: 'Developer', subtitle: 'Plans and builds', setting: 'claude \u00B7 sonnet' },
    { x: 620, title: 'Reviewer', subtitle: 'Reads the change', setting: 'codex' },
  ];

  parts.push(panel(theme, 24, 180, 832, 100, 'soft'));
  parts.push(
    text(theme, 440, 264, 'Agent tools already installed and signed in on your machine', {
      size: 12.5,
      weight: 400,
      fill: theme.muted,
    }),
  );
  parts.push(step(theme, 40, 194, 510, 44, 'Claude Code', ''));
  parts.push(step(theme, 620, 194, 220, 44, 'Codex', ''));

  for (const column of columns) {
    const centre = column.x + 110;
    parts.push(step(theme, column.x, 32, 220, 64, column.title, column.subtitle));
    parts.push(
      arrow(theme, [
        [centre, 96],
        [centre, 192],
      ]),
    );
    parts.push(
      `<rect x="${centre - 68}" y="122" width="136" height="28" rx="14" fill="${theme.accentFill}" stroke="${theme.accentStroke}" stroke-width="1.5"/>`,
    );
    parts.push(text(theme, centre, 141, column.setting, { size: 13, fill: theme.accent }));
  }

  parts.push(
    text(theme, 440, 312, 'tudun starts the tools. It never reads how they sign in.', {
      size: 14.5,
      fill: theme.accent,
    }),
  );
  return { width: 880, height: 334, body: parts.join('') };
}

function approval(theme) {
  const parts = [];
  parts.push(step(theme, 24, 70, 176, 64, 'Pull request', 'plan, gates, findings'));
  parts.push(
    arrow(theme, [
      [200, 102],
      [248, 102],
    ]),
  );
  parts.push(step(theme, 250, 70, 176, 64, 'A person reviews', 'always a person', 'accent'));

  parts.push(
    arrow(theme, [
      [426, 102],
      [456, 102],
      [456, 60],
      [484, 60],
    ]),
  );
  parts.push(
    arrow(theme, [
      [456, 102],
      [456, 172],
      [484, 172],
    ]),
  );
  parts.push(step(theme, 486, 28, 160, 64, 'Approves', 'recorded'));
  parts.push(step(theme, 486, 140, 160, 64, 'Requests changes', 'with a reason'));

  parts.push(
    arrow(
      theme,
      [
        [646, 60],
        [694, 60],
      ],
      { colour: theme.accentStroke },
    ),
  );
  parts.push(
    arrow(theme, [
      [646, 172],
      [694, 172],
    ]),
  );
  parts.push(step(theme, 696, 28, 160, 64, 'You merge it', 'tudun cannot', 'accent'));
  parts.push(step(theme, 696, 140, 160, 64, 'One more round', 'fix, gates, review'));

  parts.push(
    arrow(
      theme,
      [
        [776, 204],
        [776, 226],
        [112, 226],
        [112, 136],
      ],
      { dashed: true },
    ),
  );

  parts.push(panel(theme, 24, 248, 832, 44, 'soft'));
  parts.push(text(theme, 44, 275, 'Ledger', { anchor: 'start' }));
  parts.push(
    text(
      theme,
      112,
      275,
      'Who approved, who refused, the reason and the time are written down for every work item.',
      { size: 13.5, weight: 400, fill: theme.muted, anchor: 'start' },
    ),
  );
  return { width: 880, height: 304, body: parts.join('') };
}

function logo(theme) {
  return { width: 256, height: 256, body: logoMark(theme, 8, 8, 240) };
}

function socialCard() {
  const theme = themes.dark;
  const body = [
    `<rect width="1280" height="640" fill="#0E1116"/>`,
    logoMark(theme, 110, 190, 260),
    text(theme, 430, 300, 'tudun', { size: 120, weight: 700, anchor: 'start' }),
    text(theme, 436, 370, 'Tickets in. Reviewed pull requests out.', {
      size: 36,
      weight: 400,
      fill: theme.muted,
      anchor: 'start',
    }),
    text(theme, 436, 424, 'It never merges.', {
      size: 36,
      weight: 600,
      fill: theme.accent,
      anchor: 'start',
    }),
  ].join('');
  return { width: 1280, height: 640, body };
}

// ---------------------------------------------------------------------------------------------

function findChrome() {
  const candidates = [
    process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  const found = candidates.find((candidate) => candidate && existsSync(candidate));
  if (!found) {
    throw new Error(
      'No Chrome, Chromium or Edge found. Set the CHROME environment variable to the browser binary.',
    );
  }
  return found;
}

// Chrome writes the screenshot and then, on some machines, does not exit. So this waits for the
// file instead of the process, and stops the browser once the file has stopped growing.
async function render(chrome, workDirectory, drawing, target, scale) {
  const page = `<!doctype html><meta charset="utf-8">
<style>html,body{margin:0;background:transparent}svg{display:block;font-family:${font}}</style>
<svg xmlns="http://www.w3.org/2000/svg" width="${drawing.width}" height="${drawing.height}" viewBox="0 0 ${drawing.width} ${drawing.height}">${drawing.body}</svg>`;
  renderCount += 1;
  const pagePath = join(workDirectory, `page-${renderCount}.html`);
  writeFileSync(pagePath, page);
  mkdirSync(dirname(target), { recursive: true });
  rmSync(target, { force: true });

  const browser = spawn(
    chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--disable-extensions',
      `--user-data-dir=${join(workDirectory, `profile-${renderCount}`)}`,
      '--default-background-color=00000000',
      `--force-device-scale-factor=${scale}`,
      `--window-size=${drawing.width},${drawing.height}`,
      `--screenshot=${target}`,
      pathToFileURL(pagePath).href,
    ],
    { stdio: 'ignore' },
  );

  const written = await waitForStableFile(target, 60_000);
  stopProcessTree(browser);
  if (!written) throw new Error(`Chrome did not write ${target} within 60 seconds`);
  console.log(`wrote ${target.slice(root.length + 1).replaceAll('\\', '/')}`);
}

let renderCount = 0;

async function waitForStableFile(path, limitMs) {
  const deadline = Date.now() + limitMs;
  let lastSize = -1;
  while (Date.now() < deadline) {
    await sleep(300);
    if (!existsSync(path)) continue;
    const size = statSync(path).size;
    if (size > 0 && size === lastSize) return true;
    lastSize = size;
  }
  return false;
}

function stopProcessTree(child) {
  if (child.exitCode !== null) return;
  if (process.platform === 'win32') {
    // On Windows child.kill() leaves Chrome's helper processes running.
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGKILL');
  }
}

const chrome = findChrome();
const workDirectory = mkdtempSync(join(tmpdir(), 'tudun-diagrams-'));
try {
  const diagrams = { flow, triage, roles, approval };
  for (const [name, draw] of Object.entries(diagrams)) {
    for (const [themeName, theme] of Object.entries(themes)) {
      await render(
        chrome,
        workDirectory,
        draw(theme),
        join(root, 'docs', 'images', `${name}-${themeName}.png`),
        2,
      );
    }
  }
  await render(chrome, workDirectory, logo(themes.light), join(root, 'assets', 'logo.png'), 2);
  await render(chrome, workDirectory, logo(themes.dark), join(root, 'assets', 'logo-dark.png'), 2);
  await render(chrome, workDirectory, socialCard(), join(root, 'assets', 'social-card.png'), 1);
} finally {
  await sleep(500);
  rmSync(workDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
