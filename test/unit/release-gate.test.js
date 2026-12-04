import test from 'node:test';
import assert from 'node:assert/strict';
import { assertReleaseReady } from '../../scripts/check-release-ci.js';

const sha = 'a'.repeat(40);
const ci = { head_sha: sha, head_branch: 'main', event: 'push', status: 'completed',
  conclusion: 'success', run_number: 18, run_attempt: 1, html_url: 'https://example.com/ci' };

test('manual release requires the newest successful push CI on the exact current main SHA', () => {
  assert.equal(assertReleaseReady({ sha, main: sha, runs: [ci] }), ci);
  for (const run of [
    { ...ci, event: 'pull_request' },
    { ...ci, head_branch: 'next' },
    { ...ci, head_sha: 'b'.repeat(40) },
    { ...ci, status: 'in_progress', conclusion: null },
    { ...ci, conclusion: 'failure' },
  ]) assert.throws(() => assertReleaseReady({ sha, main: sha, runs: [run] }), /must pass/);
  assert.throws(() => assertReleaseReady({ sha, main: 'b'.repeat(40), runs: [ci] }), /main moved/);
  const rerun = { ...ci, run_attempt: 2, status: 'in_progress', conclusion: null };
  assert.throws(() => assertReleaseReady({ sha, main: sha, runs: [ci, rerun] }), /must pass/);
});
