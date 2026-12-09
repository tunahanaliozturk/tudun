import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseTasks } from './parse-tasks.ts';

describe('parseTasks', () => {
  // SRC-2, SRC-10
  it('lists the tagged open tasks of a note and no others', () => {
    const note = [
      '- [ ] Write the release notes',
      '- [ ] Fix the login redirect #tudun',
      '- [ ] Buy milk #home',
      '- [ ] Add rate limiting #tudun',
      '- [ ] Call the bank',
    ].join('\n');

    const titles = parseTasks(note, 'tudun').map((task) => task.title);

    assert.deepEqual(titles, ['Fix the login redirect', 'Add rate limiting']);
  });

  it('accepts the dash, star and plus list markers', () => {
    const note = ['- [ ] one #tudun', '* [ ] two #tudun', '+ [ ] three #tudun'].join('\n');

    const titles = parseTasks(note, 'tudun').map((task) => task.title);

    assert.deepEqual(titles, ['one', 'two', 'three']);
  });

  it('ignores checked tasks and tasks in any other state', () => {
    const note = ['- [x] done #tudun', '- [X] also done #tudun', '- [-] dropped #tudun'].join('\n');

    assert.deepEqual(parseTasks(note, 'tudun'), []);
  });

  it('matches the tag as a whole tag, ignoring case', () => {
    const note = [
      '- [ ] longer tag #tudunx',
      '- [ ] nested tag #tudun/sub',
      '- [ ] dashed tag #tudun-later',
      '- [ ] upper case tag #Tudun',
    ].join('\n');

    const titles = parseTasks(note, 'tudun').map((task) => task.title);

    assert.deepEqual(titles, ['upper case tag']);
  });

  it('takes the indented lines beneath a task as its body without their indentation', () => {
    const note = [
      '- [ ] Fix the login redirect #tudun',
      '    After login the user lands on /home.',
      '',
      '    It should return to the page they asked for.',
      '',
      '- [ ] Another task',
    ].join('\n');

    const [task] = parseTasks(note, 'tudun');

    assert.equal(
      task?.body,
      'After login the user lands on /home.\n\nIt should return to the page they asked for.',
    );
  });

  it('gives a task with nothing beneath it an empty body', () => {
    const [task] = parseTasks('- [ ] Alone #tudun\n- [ ] Next', 'tudun');

    assert.equal(task?.body, '');
  });

  it('keeps an untagged task nested under a tagged task as part of its body', () => {
    const note = [
      '- [ ] Build the importer #tudun',
      '  - [ ] read the file',
      '  - [ ] check the header',
    ].join('\n');

    const tasks = parseTasks(note, 'tudun');

    assert.deepEqual(
      tasks.map((task) => task.body),
      ['- [ ] read the file\n- [ ] check the header'],
    );
  });

  it('does not pick up an untagged task nested under a tagged one as a task', () => {
    const note = ['- [ ] Parent #tudun', '  - [ ] child'].join('\n');

    assert.equal(parseTasks(note, 'tudun').length, 1);
  });

  it('reads the repository from an inline field on the task line and removes it from the title', () => {
    const [task] = parseTasks('- [ ] Fix it [repository:: acme/api] #tudun', 'tudun');

    assert.equal(task?.repository, 'acme/api');
    assert.equal(task.title, 'Fix it');
  });

  it('reads the repository from an inline field in the body and removes it from the body', () => {
    const note = ['- [ ] Fix it #tudun', '  [repository:: acme/web]', '  Details here.'].join('\n');

    const [task] = parseTasks(note, 'tudun');

    assert.equal(task?.repository, 'acme/web');
    assert.equal(task.body, 'Details here.');
  });

  it('leaves the repository out when the task names none', () => {
    const [task] = parseTasks('- [ ] Fix it #tudun', 'tudun');

    assert.equal(task !== undefined && 'repository' in task, false);
  });

  it('reads a trailing block id and removes it from the title', () => {
    const [task] = parseTasks('- [ ] Fix it #tudun ^abc123', 'tudun');

    assert.equal(task?.blockId, 'abc123');
    assert.equal(task.title, 'Fix it');
  });

  it('reads the target of a wikilink with an alias or heading', () => {
    const note = [
      '- [ ] Do [[Login plan|the plan]] #tudun',
      '- [ ] Do [[Billing plan#Scope]] #tudun',
      '- [ ] Do nothing linked #tudun',
    ].join('\n');

    const linkedNotes = parseTasks(note, 'tudun').map((task) => task.linkedNote);

    assert.deepEqual(linkedNotes, ['Login plan', 'Billing plan', undefined]);
  });

  it('shows a link in the title as the words a reader sees, not as link syntax', () => {
    const note =
      '- [ ] #tudun [[Health endpoint]]\n- [ ] #tudun Do [[Plans/Billing|the billing plan]]\n';

    const titles = parseTasks(note, 'tudun').map((task) => task.title);

    assert.deepEqual(titles, ['Health endpoint', 'Do the billing plan']);
  });

  it('turns the other tags on the task line into labels', () => {
    const [task] = parseTasks('- [ ] Fix it #bug #tudun #area/auth', 'tudun');

    assert.deepEqual(task?.labels, ['bug', 'area/auth']);
  });

  it('never treats a task inside a fenced code block as a task', () => {
    const note = [
      '```md',
      '- [ ] in backticks #tudun',
      '```',
      '~~~',
      '- [ ] in tildes #tudun',
      '~~~',
      '- [ ] real one #tudun',
    ].join('\n');

    const titles = parseTasks(note, 'tudun').map((task) => task.title);

    assert.deepEqual(titles, ['real one']);
  });

  it('handles Windows line endings', () => {
    const note = '- [ ] Fix it #tudun\r\n    First line\r\n    Second line\r\n- [ ] Other\r\n';

    const [task] = parseTasks(note, 'tudun');

    assert.equal(task?.title, 'Fix it');
    assert.equal(task.body, 'First line\nSecond line');
  });

  it('reports the one-based line of each task', () => {
    const note = ['# Plan', '', '- [ ] first #tudun', '- [ ] skipped', '- [ ] second #tudun'].join(
      '\n',
    );

    const lines = parseTasks(note, 'tudun').map((task) => task.line);

    assert.deepEqual(lines, [3, 5]);
  });

  // SRC-10
  it('removes the same indentation from a tab-indented and a space-indented body line', () => {
    const note = ['- [ ] #tudun Fix it', '\t\tfirst', '        second'].join('\n');

    const [task] = parseTasks(note, 'tudun');

    assert.equal(task?.body, 'first\nsecond');
  });

  // S-1: these inputs took seconds to minutes before the patterns were tightened.
  it('reads a long line of unclosed brackets quickly', () => {
    // The input is large enough that a pattern which backtracks takes minutes,
    // and one which does not takes milliseconds. The limit sits far from both,
    // so this is the one test that reads the clock (Q-7) and still cannot flake.
    const length = 200_000;
    const unclosedLinks = `- [ ] #tudun ${'[['.repeat(length)}`;
    const unclosedField = `- [ ] #tudun [repository::${' '.repeat(length)}`;
    const started = performance.now();

    parseTasks(
      `${unclosedLinks}\n${unclosedField}\n    [repository::${' '.repeat(length)}`,
      'tudun',
    );

    assert.ok(performance.now() - started < 5000);
  });

  it('reads a long run of text after an unclosed link quickly', () => {
    const started = performance.now();

    const [task] = parseTasks(`- [ ] #tudun [[${'a'.repeat(200_000)}`, 'tudun');

    assert.equal(task?.linkedNote, undefined);
    assert.ok(performance.now() - started < 5000);
  });

  // SRC-11, TRI-7
  it('leaves the block tudun wrote out of the body', () => {
    const note = [
      '- [ ] #tudun Fix the login redirect',
      '    Goal: land on the page the user asked for.',
      '    > **tudun:** This is not ready to build yet. 1 thing is missing:',
      '    >',
      '    > 1. **Acceptance criteria**: There is no part.',
      '    > <!-- /tudun -->',
      '- [ ] Next',
    ].join('\n');

    const [task] = parseTasks(note, 'tudun');

    assert.equal(task?.body, 'Goal: land on the page the user asked for.');
  });

  it('keeps a quote the user wrote in the body', () => {
    const note = [
      '- [ ] #tudun Fix it',
      '    > a quote from the ticket',
      '    Goal: one.',
      '    > **tudun:** Question.',
      '    > more',
      '    > <!-- /tudun -->',
      '    Afterwards: two.',
    ].join('\n');

    const [task] = parseTasks(note, 'tudun');

    assert.equal(task?.body, '> a quote from the ticket\nGoal: one.\nAfterwards: two.');
  });

  it('keeps a quote the user wrote directly beneath the end marker as body', () => {
    const note = [
      '- [ ] #tudun Fix it',
      '    Goal: one.',
      '    > **tudun:** Question.',
      '    >',
      '    > <!-- /tudun -->',
      '    > my own quote',
    ].join('\n');

    const [task] = parseTasks(note, 'tudun');

    assert.equal(task?.body, 'Goal: one.\n> my own quote');
    assert.deepEqual(task.tudunBlock, { firstLine: 3, lastLine: 5 });
    assert.equal(task.bodyEndLine, 6);
  });

  it('keeps the block of a task and the block of its nested task apart', () => {
    const note = [
      '- [ ] #tudun Parent',
      '    Goal.',
      '    - [ ] #tudun Child',
      '        child text',
      '        > **tudun:** child question',
      '        > <!-- /tudun -->',
      '    > **tudun:** parent question',
      '    > <!-- /tudun -->',
    ].join('\n');

    const [parent, child] = parseTasks(note, 'tudun');

    assert.deepEqual(parent?.tudunBlock, { firstLine: 7, lastLine: 8 });
    assert.deepEqual(child?.tudunBlock, { firstLine: 5, lastLine: 6 });
    assert.equal(parent.body, 'Goal.\n- [ ] #tudun Child\n    child text');
    assert.equal(child.body, 'child text');
  });

  it('reads a block from before the end marker existed as the start line and the quote lines at its own indentation', () => {
    const note = [
      '- [ ] #tudun Fix it',
      '    Goal: one.',
      '    > **tudun:** Old question.',
      '    >',
      '    > more',
      '        > a deeper quote',
      '    After.',
    ].join('\n');

    const [task] = parseTasks(note, 'tudun');

    assert.deepEqual(task?.tudunBlock, { firstLine: 3, lastLine: 5 });
    assert.equal(task.body, 'Goal: one.\n    > a deeper quote\nAfter.');
  });

  it('ends the block at the first line that does not start with a quote mark', () => {
    const note = [
      '- [ ] #tudun Fix it',
      '  > **tudun:** Question.',
      '',
      '  > a quote of mine',
    ].join('\n');

    const [task] = parseTasks(note, 'tudun');

    assert.equal(task?.body, '> a quote of mine');
  });

  it('reports where the block sits', () => {
    const note = [
      '# Plan',
      '- [ ] #tudun Fix it',
      '    Goal: one.',
      '    > **tudun:** Question.',
      '    >',
      '    > 1. Thing',
      '    > <!-- /tudun -->',
      '- [ ] Next',
    ].join('\n');

    const [task] = parseTasks(note, 'tudun');

    assert.deepEqual(task?.tudunBlock, { firstLine: 4, lastLine: 7 });
  });

  it('reports no block when tudun has written none', () => {
    const [task] = parseTasks('- [ ] #tudun Fix it\n    Goal: one.', 'tudun');

    assert.equal(task !== undefined && 'tudunBlock' in task, false);
  });

  it('puts the end of the body at the last line that has text', () => {
    const note = [
      '- [ ] #tudun Fix it',
      '    Goal: one.',
      '',
      '    More.',
      '',
      '',
      '- [ ] Next',
    ].join('\n');

    const [task] = parseTasks(note, 'tudun');

    assert.equal(task?.bodyEndLine, 4);
  });

  it('puts the end of the body at the task line when the task has no body', () => {
    const note = ['# Plan', '- [ ] #tudun Fix it', '', '- [ ] Next'].join('\n');

    const [task] = parseTasks(note, 'tudun');

    assert.equal(task?.bodyEndLine, 2);
  });

  it('does not count tudun block lines as the end of the body', () => {
    const note = ['- [ ] #tudun Fix it', '    Goal: one.', '    > **tudun:** Question.'].join('\n');

    const [task] = parseTasks(note, 'tudun');

    assert.equal(task?.bodyEndLine, 2);
  });

  it('gives a task with a block and no other body an empty body, the task line as body end and the block location', () => {
    const note = [
      '- [ ] #tudun Fix it',
      '    > **tudun:** Question.',
      '    > more',
      '- [ ] Next',
    ].join('\n');

    const [task] = parseTasks(note, 'tudun');

    assert.equal(task?.body, '');
    assert.equal(task.bodyEndLine, 1);
    assert.deepEqual(task.tudunBlock, { firstLine: 2, lastLine: 3 });
  });

  it('reports the indentation of the first body line, or the task indentation plus four spaces', () => {
    const [withBody] = parseTasks('  - [ ] #tudun with body\n      text', 'tudun');
    const [withoutBody] = parseTasks('\t- [ ] #tudun without', 'tudun');

    assert.equal(withBody?.bodyIndentation, '      ');
    assert.equal(withoutBody?.bodyIndentation, '\t    ');
  });

  it('reads a body of very many lines', () => {
    const note = ['- [ ] #tudun Fix it', ...Array<string>(200_000).fill('    line')].join('\n');

    const [task] = parseTasks(note, 'tudun');

    assert.equal(task?.body.split('\n').length, 200_000);
  });
});
