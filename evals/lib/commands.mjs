import { readFileSync } from 'node:fs';

// What a session ran: every Bash command in its stream-json transcript,
// subagents' included. Pure helpers below decide whether one of those
// commands ran the whole test suite.

export function bashCommands(transcriptPath) {
  let text;
  try {
    text = readFileSync(transcriptPath, 'utf8');
  } catch {
    return [];
  }
  const commands = [];
  for (const line of text.split('\n')) {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event.type !== 'assistant') continue;
    for (const part of event.message?.content ?? []) {
      if (part.type === 'tool_use' && part.name === 'Bash' && typeof part.input?.command === 'string') {
        commands.push(part.input.command);
      }
    }
  }
  return commands;
}

// Splits a shell command into the simple commands it runs, each as its words,
// with leading variable assignments and wrappers (timeout, env, time, nice) dropped.
// Not a shell parser: good enough to tell `./checks.sh` from `cat checks.sh`.
export function simpleCommands(command) {
  return withoutProse(command)
    .replace(/\\\n/g, ' ')
    .split(/\n|&&|\|\||[;|&()]|\$\(/)
    .map((segment) => withoutRedirects(segment.trim().split(/\s+/).filter(Boolean)))
    .map(stripWrappers)
    .filter((words) => words.length > 0);
}

// Text a command only carries, never runs: heredoc bodies, single-quoted
// strings with spaces, and double-quoted ones with spaces and no `$(`. A PR body
// that says "`npm test` passes" is not a run of npm test.
function withoutProse(command) {
  return command
    .replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2(?=\n|$)/g, ' PROSE')
    .replace(/'[^']*\s[^']*'/g, 'PROSE')
    .replace(/"(?:[^"\\]|\\.)*"/g, (quoted) => (/\s/.test(quoted) && !quoted.includes('$(') ? 'PROSE' : quoted));
}

// Drops redirections (`2>`, `> out.log`, `<in`) so their targets don't read as arguments.
function withoutRedirects(words) {
  const kept = [];
  for (let i = 0; i < words.length; i += 1) {
    if (/^\d*[<>]+$/.test(words[i])) i += 1;
    else if (!/^\d*[<>]/.test(words[i])) kept.push(words[i]);
  }
  return kept;
}

function stripWrappers(words) {
  let rest = words;
  for (;;) {
    if (/^\w+=/.test(rest[0] ?? '')) rest = rest.slice(1);
    else if (['env', 'time', 'nice', 'command', 'exec'].includes(rest[0])) rest = rest.slice(1);
    else if (rest[0] === 'timeout') rest = rest.slice(rest[1]?.startsWith('-') ? 3 : 2);
    else return rest;
  }
}

const unquote = (word) => word.replace(/\\$/, '').replace(/^['"]|['"]$/g, '');

// The gate fixture's whole suite: running checks.sh, not reading it.
export function runsChecksScript(command) {
  const isScript = (word) => /(^|\/)checks\.sh$/.test(unquote(word ?? ''));
  return simpleCommands(command).some(([first, second]) =>
    isScript(first) || (['sh', 'bash'].includes(first) && isScript(second)));
}

// The small fixture's whole suite: `npm test` with no files, or `node --test`
// over everything (no files, a directory, or a glob). Naming test files is not.
export function runsWholeNodeSuite(command) {
  return simpleCommands(command).some((words) => {
    if (['npm', 'pnpm', 'yarn'].includes(words[0])) {
      const rest = words[1] === 'run' ? words.slice(2) : words.slice(1);
      if (!['test', 't'].includes(rest[0])) return false;
      const dashes = rest.indexOf('--');
      return dashes === -1 || !namesTestFiles(rest.slice(dashes + 1));
    }
    if (words[0] === 'node' && words.includes('--test')) return !namesTestFiles(words.slice(1));
    return false;
  });
}

function namesTestFiles(args) {
  const files = args.map(unquote).filter((arg) => !arg.startsWith('-'));
  return files.length > 0 && files.every((file) => /\.m?[jt]s$/.test(file) && !file.includes('*'));
}
