import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function assertReleaseReady({ sha, main, runs }) {
  if (!sha || main !== sha) throw new Error('main moved since this release was requested; run it again on the current main branch.');
  const newest = runs
    .filter((run) => run.head_sha === sha && run.head_branch === 'main' && run.event === 'push')
    .sort((a, b) => b.run_number - a.run_number || b.run_attempt - a.run_attempt)[0];
  if (newest?.status !== 'completed' || newest.conclusion !== 'success') {
    throw new Error(`The latest main CI push for ${sha.slice(0, 7)} must pass before release. ${newest?.html_url ?? 'No matching CI run found.'}`);
  }
  return newest;
}

const cli = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (cli) {
  const { GITHUB_REPOSITORY: repo, GITHUB_SHA: sha, GITHUB_REF: ref, GITHUB_EVENT_NAME: event } = process.env;
  if (ref !== 'refs/heads/main' || event !== 'workflow_dispatch' || !repo || !/^[a-f0-9]{40}$/.test(sha ?? ''))
    throw new Error('Run the release workflow manually on main.');
  const api = (...args) => JSON.parse(execFileSync('gh', ['api', ...args], { encoding: 'utf8' }));
  const main = api(`repos/${repo}/git/ref/heads/main`).object.sha;
  const { workflow_runs: runs } = api('--method', 'GET', `repos/${repo}/actions/workflows/ci.yml/runs`,
    '-f', 'branch=main', '-f', 'event=push', '-f', `head_sha=${sha}`, '-F', 'per_page=10');
  console.log(`Verified push CI on main: ${assertReleaseReady({ sha, main, runs }).html_url}`);
}
