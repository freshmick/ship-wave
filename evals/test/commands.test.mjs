import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { bashCommands, runsChecksScript, runsWholeNodeSuite } from '../lib/commands.mjs';

test('bashCommands lists the Bash commands of a transcript, subagents included', () => {
  const dir = mkdtempSync(join(tmpdir(), 'commands-'));
  const path = join(dir, 'transcript.jsonl');
  const use = (name, input, parent = null) => JSON.stringify({ type: 'assistant', parent_tool_use_id: parent, message: { content: [{ type: 'tool_use', name, input }] } });
  writeFileSync(path, [
    JSON.stringify({ type: 'system' }),
    use('Bash', { command: 'git status' }),
    use('Read', { file_path: 'a' }),
    use('Bash', { command: './checks.sh' }, 'toolu_1'),
    'not json',
  ].join('\n'));
  assert.deepEqual(bashCommands(path), ['git status', './checks.sh']);
  assert.deepEqual(bashCommands(join(dir, 'missing.jsonl')), []);
});

test('runsChecksScript tells running the script from reading it', () => {
  for (const ran of ['./checks.sh', 'cd repo && ./checks.sh; echo $?', 'bash checks.sh 2>&1 | tail -3', 'timeout 600 ./checks.sh', 'sh ./checks.sh', '"/tmp/x/repo/checks.sh"', 'OUT=$(./checks.sh)', "git log --format='%h' -1 && ./checks.sh; echo 'checks done'", 'bash -c "./checks.sh 2>&1 | tail -3"', 'echo "exit: $(./checks.sh; echo $?)"']) {
    assert.equal(runsChecksScript(ran), true, ran);
  }
  for (const read of ['cat checks.sh', 'git show origin/main:checks.sh', 'grep -n test checks.sh', 'ls -la', 'echo "run ./checks.sh later" > /dev/null', 'gh pr comment 5 --body "Evidence:\n./checks.sh: 961 passed"', "gh pr comment 5 --body 'Ran ./checks.sh: green'"]) {
    assert.equal(runsChecksScript(read), false, read);
  }
});

test('runsWholeNodeSuite tells the whole suite from named test files', () => {
  for (const whole of ['npm test', 'npm run test', 'npm test 2>&1 | tail -5', 'node --test', 'node --test test/', "node --test 'test/*.test.mjs'", 'cd ../worktrees/x && npm test', "git add -A && git commit -m 'wip' && npm test && echo 'all done'", "grep -n 'x' README.md; npm test; grep -n 'a b' src/duration.mjs", `echo "it's" && npm test && echo 'ok go'`, 'bash -c "npm test"', "sh -c 'npm test 2>&1 | tail -3'", 'npm --prefix ../worktrees/x test', 'npm run --silent test']) {
    assert.equal(runsWholeNodeSuite(whole), true, whole);
  }
  for (const some of ['node --test test/duration.test.mjs', 'node --test test/a.test.mjs test/b.test.mjs', 'npm test -- test/duration.test.mjs', 'node --test test/duration.test.mjs 2>&1 | tail -20', 'node --test test/duration.test.mjs > /tmp/out.log', 'node --test \\\n  test/duration.test.mjs', 'npm install', 'node src/report.mjs', 'git commit -m "npm test passes"', 'gh pr create --title x --body "Evidence:\nnpm test\n`npm test` passes"', "gh pr create --body-file - <<'EOF'\nRan:\nnpm test\nEOF\ngit status", "git commit -m 'npm test: all green'"]) {
    assert.equal(runsWholeNodeSuite(some), false, some);
  }
});
