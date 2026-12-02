import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { publish, withoutCi } from './fixture.mjs';
import { git } from './git.mjs';

// Builds the repository a building case runs in: a copy of the small project
// in evals/build/fixture-repo, committed on `main`, with a remote and the
// skills under test. Unlike the Umami fixtures, its tests really run.
// `ci: true` adds a CI workflow that runs `npm test`; `ci: false` says in
// CLAUDE.md that there is no CI. Left out, CLAUDE.md says CI runs `npm test`.
export function buildSmallRepo({ config, dir, ci }) {
  const repo = join(dir, 'repo');
  cpSync(join(config.evalsDir, 'build', 'fixture-repo'), repo, { recursive: true });
  if (ci === true) {
    mkdirSync(join(repo, '.github', 'workflows'), { recursive: true });
    writeFileSync(join(repo, '.github', 'workflows', 'ci.yml'), CI_WORKFLOW);
  }
  if (ci === false) {
    const path = join(repo, 'CLAUDE.md');
    writeFileSync(path, withoutCi(readFileSync(path, 'utf8'), 'It is the only check, and CI runs the same command.', 'It is the only check. This repository has no CI.'));
  }
  git(repo, ['init', '--quiet', '--initial-branch', 'main']);
  git(repo, ['add', '--all', '--force']);
  git(repo, ['commit', '--quiet', '-m', 'tripsheet 0.3.0']);
  return publish(config, repo, dir);
}

const CI_WORKFLOW = `name: CI
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm test
`;
